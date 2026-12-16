import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo, AppState, Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { moveUpcoming, queueInsertionIndex, shuffled } from '@cove/core';
import type {
  ProviderTrack,
  QueueEntry,
  QueueSong,
  Song,
  StreamQuality,
} from '@cove/core';
import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { mediaArtist } from '../search/track-credits';
import { useTrackArtists } from '../search/track-artists';
import { useAudioEngine } from '../../platform/audio';
import type { AudioStatus, AudioTrack } from '../../platform/audio.types';
import { createStreamPrefetch } from '../../platform/stream-prefetch';
import { offlineStore } from '../../platform/offline-store';
import { useServices, useSession } from '../../app/session';
import { playbackStorage } from '../../platform/playback-storage';
import { INITIAL_LOOKAHEAD, initialQueueWindow } from './queue-window';
import { playbackScope } from './checkpoint-scope';
import type { PlaybackCheckpoint } from './playback-checkpoint';
import {
  nextRepeatMode,
  reorderForShuffle,
  type RepeatMode,
} from './queue-modes';
import { usePlaybackReporting } from './use-playback-reporting';
import { audioQuality } from './audio-quality';
import { useCarMedia } from '../car/use-car-media';
import { useStreamQuality } from '../connection/stream-quality-settings';

type ExtendQueue = (
  signal: AbortSignal,
  append: (songs: readonly Song[]) => void,
) => Promise<void>;
type SeedQueue = (signal: AbortSignal) => Promise<readonly Song[]>;
const APPEND_BATCH = 8;

type PlaybackQueue = {
  entries: readonly QueueEntry[];
  current?: QueueSong;
  quality?: string;
  currentIndex: number;
  error?: string;
};
type PlaybackSummary = {
  playing: boolean;
  buffering: boolean;
  message?: string;
  shuffle: boolean;
  repeat: RepeatMode;
};
export type PlaybackActions = {
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  wrapRepeat: () => void;
  prefetchUpcoming: (signal: AbortSignal) => Promise<void>;
  restore: (checkpoint: PlaybackCheckpoint) => void;
  artwork: (song: QueueSong, size?: number) => string | undefined;
  play: (
    songs: readonly QueueSong[] | SeedQueue,
    start?: number,
    shuffle?: boolean,
    extend?: ExtendQueue,
  ) => void;
  playEntry: (key: string, mode?: 'play' | 'preserve') => void;
  enqueue: (
    song: QueueSong | readonly QueueSong[],
    position: 'next' | 'last',
  ) => void;
  remove: (key: string) => void;
  move: (fromKey: string, toKey: string) => void;
  toggle: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
};
const PlaybackQueueContext = createContext<PlaybackQueue | null>(null);
const PlaybackStatusContext = createContext<AudioStatus | null>(null);
const PlaybackSummaryContext = createContext<PlaybackSummary | null>(null);
const PlaybackBusyContext = createContext(false);
const PlaybackActionsContext = createContext<PlaybackActions | null>(null);
function queueMediaId(key: string) {
  return `cove-queue:${key}`;
}
export function providerSong(track: ProviderTrack): QueueSong {
  return {
    id: track.target,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    providerPlayback: { track, sessionId: Crypto.randomUUID() },
  };
}
export function PlaybackProvider({ children }: PropsWithChildren) {
  const { library, providers, providerKey } = useServices();
  const cache = useQueryClient();
  const { session } = useSession();
  const accountId = session?.accountId ?? '';
  const scope = playbackScope(library.connection);
  const [resume, setResume] = useState<{ index: number; seconds: number }>();
  const pendingResume = useRef<typeof resume>(undefined);
  const resumePlay = useRef(false);
  const restoringSeek = useRef<typeof resume>(undefined);
  const queueProviderKey = useRef(providerKey);
  const { engine, status } = useAudioEngine();
  const { data: streamQuality = 'server' } = useStreamQuality();
  const prefetch = useMemo(createStreamPrefetch, []);
  const queueQuality = useRef<StreamQuality>(streamQuality);
  const sourceQuality = useRef(new WeakMap<QueueSong, string>());
  const [entries, setEntries] = useState<readonly QueueEntry[]>([]);
  const entriesRef = useRef(entries);
  const [error, setError] = useState<string>();
  const [feedback, setFeedback] = useState<{ text: string; key: string }>();
  const [busy, setBusy] = useState(false);
  const active = useRef(true);
  const [offset, setOffset] = useState(0);
  // The native playlist projects entries [start, end) from the logical queue.
  const window = useRef({ start: 0, end: 0 });
  const sequence = useRef(0);
  const selection = useRef(0);
  const originalOrder = useRef<string[] | undefined>(undefined);
  const repeatMode = useRef<RepeatMode>('none');
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>('none');
  const request = useRef<AbortController | null>(null);
  const refill = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Play-last items follow the rest of a library that is still being paged in.
  const deferredTail = useRef(0);
  const filling = useRef(false);
  const nativeIndex =
    entries.length && status.currentIndex >= 0
      ? offset + status.currentIndex
      : -1;
  const currentIndex = resume?.index ?? nativeIndex;
  const currentEntry = entries[currentIndex];
  const current = currentEntry?.song;
  // Credits can arrive after the native player has already started this entry.
  const currentArtists = useTrackArtists(current?.providerPlayback?.track);
  usePlaybackReporting(
    library,
    current?.providerPlayback ? undefined : currentEntry,
    status,
  );
  const latest = useRef({ status, currentEntry });
  useLayoutEffect(() => {
    latest.current = { status, currentEntry };
  }, [status, currentEntry]);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(undefined), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      request.current?.abort();
      if (refill.current !== null) clearTimeout(refill.current);
      refill.current = null;
      engine.stop();
      prefetch.clear();
    };
  }, [engine, prefetch]);
  useEffect(() => {
    if (!currentEntry) return;
    const { key, song } = currentEntry;
    try {
      engine.metadata({
        mediaId: queueMediaId(key),
        title: song.title,
        artist: currentArtists ?? song.artist,
        album: song.album,
        artwork: song.providerPlayback
          ? song.providerPlayback.track.artwork
          : library.artwork(song.coverArt),
      });
    } catch {
      setError('System playback controls are unavailable.');
    }
  }, [currentEntry, currentArtists, engine, library]);
  useEffect(() => {
    if (
      !resume ||
      restoringSeek.current === resume ||
      nativeIndex !== resume.index ||
      !status.loaded ||
      status.buffering
    )
      return;
    restoringSeek.current = resume;
    const seconds = Math.min(resume.seconds, status.duration || resume.seconds);
    void engine
      .seek(seconds)
      .then(() => {
        if (!active.current || pendingResume.current !== resume) return;
        pendingResume.current = undefined;
        setResume(undefined);
        if (resumePlay.current) engine.play();
      })
      .catch(() => {
        if (!active.current || pendingResume.current !== resume) return;
        pendingResume.current = undefined;
        setResume(undefined);
        setError('Could not restore the saved playback position.');
      });
  }, [
    engine,
    nativeIndex,
    resume,
    status.buffering,
    status.duration,
    status.loaded,
  ]);
  const actions = useMemo<
    PlaybackActions & {
      refillNative: () => void;
      refreshDownload: (song: Song, previousId: string) => void;
    }
  >(() => {
    function clearResume() {
      pendingResume.current = undefined;
      resumePlay.current = false;
      setResume(undefined);
    }
    function artwork(song: QueueSong, size?: number) {
      return song.providerPlayback
        ? song.providerPlayback.track.artwork
        : library.artwork(song.coverArt, size);
    }
    function cacheKey(song: QueueSong) {
      return JSON.stringify([song.id, queueQuality.current]);
    }
    function source({ key, song }: QueueEntry): AudioTrack {
      const mediaId = queueMediaId(key);
      const { title, artist, album, duration } = song;
      const provider = song.providerPlayback;
      if (provider && !providers) throw new Error('Connect ZenSync first.');
      if (provider && providers)
        return {
          ...providers.stream(provider.track, provider.sessionId),
          mediaId,
          title,
          artist: mediaArtist(cache, providerKey, song),
          album,
          duration,
        };
      const local = offlineStore.localCopy(accountId, song.id);
      sourceQuality.current.set(
        song,
        audioQuality(song, queueQuality.current, local?.copy),
      );
      return {
        uri:
          local?.uri ??
          prefetch.uri(cacheKey(song)) ??
          library.stream(song.id, queueQuality.current),
        mediaId,
        title,
        artist,
        album,
        duration: local?.copy.song.duration || duration,
      };
    }
    function metadata({ key, song }: QueueEntry) {
      return {
        mediaId: queueMediaId(key),
        title: song.title,
        artist: mediaArtist(cache, providerKey, song),
        album: song.album,
        artwork: artwork(song),
      };
    }
    function update(next: readonly QueueEntry[]) {
      entriesRef.current = next;
      setEntries(next);
    }
    function entry(song: QueueSong): QueueEntry {
      return { key: String(++sequence.current), song };
    }
    function stopRefill() {
      if (refill.current !== null) clearTimeout(refill.current);
      refill.current = null;
    }
    function currentLogicalIndex() {
      return entriesRef.current.length
        ? window.current.start + Math.max(0, engine.currentIndex())
        : -1;
    }
    function nativeTarget() {
      return entriesRef.current.length - deferredTail.current;
    }
    function canLoopNative() {
      return (
        !filling.current &&
        window.current.start === 0 &&
        window.current.end === entriesRef.current.length
      );
    }
    function syncLoop() {
      const mode = repeatMode.current;
      engine.setLoop(mode === 'all' && !canLoopNative() ? 'none' : mode);
    }
    function scheduleRefill() {
      if (window.current.end >= nativeTarget() || refill.current !== null)
        return;
      refill.current = setTimeout(() => {
        refill.current = null;
        run(() => fillNative(), false);
      }, 16);
    }
    function fillNative(limit = APPEND_BATCH) {
      const target = nativeTarget();
      const previousEnd = window.current.end;
      const { status } = latest.current;
      const continueRepeat =
        repeatMode.current === 'all' &&
        status.finished &&
        !status.playing &&
        !status.buffering &&
        currentLogicalIndex() === previousEnd - 1;
      const end = Math.min(previousEnd + limit, target);
      while (window.current.end < end) {
        const queued = entriesRef.current[window.current.end];
        if (!queued) break;
        engine.append(source(queued));
        window.current.end++;
      }
      syncLoop();
      if (continueRepeat && window.current.end > previousEnd) {
        engine.skipTo(previousEnd - window.current.start);
        engine.play();
      }
      scheduleRefill();
    }
    function loadAround(index: number, play: boolean) {
      stopRefill();
      const { start, end } = initialQueueWindow(index, nativeTarget());
      const tracks = entriesRef.current.slice(start, end);
      window.current = { start, end };
      setOffset(start);
      engine.load(tracks.map(source), index - start);
      const selected = entriesRef.current[index];
      if (selected) engine.metadata(metadata(selected));
      syncLoop();
      if (play) engine.play();
      scheduleRefill();
    }
    function refreshDownload(song: Song, previousId: string) {
      const ids = new Set([previousId, song.id]);
      prefetch.forget((key) =>
        [...ids].some((id) => key.startsWith(`[${JSON.stringify(id)},`)),
      );
      const matches = (entry: QueueEntry) =>
        !entry.song.providerPlayback && ids.has(entry.song.id);
      if (!entriesRef.current.some(matches)) return;
      run(() => {
        const { start, end } = window.current;
        const index = currentLogicalIndex();
        const old = entriesRef.current;
        const next = old.map((entry) =>
          matches(entry) ? { ...entry, song } : entry,
        );
        update(next);
        if (
          index < start ||
          index >= end ||
          !old.slice(start, end).some(matches)
        )
          return;
        if (
          !old.slice(start, index + 1).some(matches) &&
          engine.replaceUpcoming(
            index - start,
            next.slice(index + 1, end).map(source),
          )
        )
          return;

        const { playing, currentTime } = latest.current.status;
        const point =
          pendingResume.current ??
          (currentTime > 0 ? { index, seconds: currentTime } : undefined);
        if (!pendingResume.current) resumePlay.current = playing;
        pendingResume.current = point;
        setResume(point);
        loadAround(index, !point && playing);
      }, false);
    }
    function run(action: () => void | Promise<void>, clearError = true) {
      if (clearError) setError(undefined);
      try {
        void Promise.resolve(action()).catch(() => {
          if (active.current)
            setError(
              'Playback could not complete. Check your connection and try again.',
            );
        });
      } catch {
        setError(
          'Playback could not complete. Check your connection and try again.',
        );
      }
    }
    function play(
      songs: readonly QueueSong[] | SeedQueue,
      start = 0,
      shuffle = false,
      extend?: ExtendQueue,
    ) {
      if (typeof songs !== 'function' && !songs.length) return;
      request.current?.abort();
      filling.current = false;
      deferredTail.current = 0;
      scheduleRefill();
      const controller = new AbortController();
      request.current = controller;
      setBusy(true);
      run(async () => {
        try {
          const seed = await (typeof songs === 'function'
            ? songs(controller.signal)
            : songs);
          if (controller.signal.aborted) return;
          if (!seed.length) throw new Error('No songs are available.');
          await Promise.all([
            engine.prepare(),
            offlineStore.ready().catch(() => undefined),
          ]);
          if (controller.signal.aborted) return;
          const seedEntries = seed.map(entry);
          originalOrder.current = shuffle
            ? seedEntries.map(({ key }) => key)
            : undefined;
          setShuffle(shuffle);
          const ordered = shuffle ? shuffled(seedEntries) : seedEntries;
          const index = shuffle
            ? 0
            : Math.max(0, Math.min(start, ordered.length - 1));
          filling.current = Boolean(extend);
          deferredTail.current = 0;
          queueQuality.current = streamQuality;
          queueProviderKey.current = providerKey;
          clearResume();
          engine.stop();
          prefetch.clear();
          update(ordered);
          loadAround(index, true);
          setBusy(false);
          if (extend) {
            try {
              await extend(controller.signal, (added) => {
                if (controller.signal.aborted || !added.length) return;
                const existing = entriesRef.current;
                const end = existing.length - deferredTail.current;
                const addedEntries = added.map(entry);
                const baseline = originalOrder.current;
                if (baseline) {
                  const tail = baseline.slice(
                    baseline.length - deferredTail.current,
                  );
                  originalOrder.current = [
                    ...baseline.slice(
                      0,
                      baseline.length - deferredTail.current,
                    ),
                    ...addedEntries.map(({ key }) => key),
                    ...tail,
                  ];
                }
                update([
                  ...existing.slice(0, end),
                  ...(baseline ? shuffled(addedEntries) : addedEntries),
                  ...existing.slice(end),
                ]);
                fillNative();
              });
            } finally {
              if (!controller.signal.aborted) {
                filling.current = false;
                deferredTail.current = 0;
                fillNative();
                if (
                  repeatMode.current === 'all' &&
                  latest.current.status.finished &&
                  currentLogicalIndex() === entriesRef.current.length - 1
                )
                  loadAround(0, true);
              }
            }
          }
        } catch (issue) {
          if (!controller.signal.aborted) throw issue;
        } finally {
          if (!controller.signal.aborted) setBusy(false);
        }
      });
    }
    return {
      toggleShuffle() {
        run(() => {
          const queued = entriesRef.current;
          const previousOrder = originalOrder.current;
          const nextOrder = previousOrder
            ? undefined
            : queued.map(({ key }) => key);
          for (let attempt = 0; attempt < 2; attempt++) {
            const index = currentLogicalIndex();
            if (!queued[index]) return;
            const reordered = reorderForShuffle(
              queued,
              index,
              previousOrder,
              deferredTail.current,
            );
            const changed = reordered.findIndex(
              (entry, position) => entry !== queued[position],
            );
            if (changed >= 0 && changed < window.current.end) {
              const end = Math.min(index + INITIAL_LOOKAHEAD, nativeTarget());
              const tracks = reordered.slice(index + 1, end).map(source);
              if (!engine.replaceUpcoming(index - window.current.start, tracks))
                continue;
              window.current.end = end;
            }
            originalOrder.current = nextOrder;
            setShuffle(Boolean(nextOrder));
            if (changed >= 0) update(reordered);
            syncLoop();
            scheduleRefill();
            return;
          }
          setError('The track changed while updating shuffle. Try again.');
        });
      },
      cycleRepeat() {
        run(() => {
          repeatMode.current = nextRepeatMode(repeatMode.current);
          setRepeat(repeatMode.current);
          syncLoop();
        });
      },
      refillNative() {
        if (
          window.current.end < nativeTarget() &&
          window.current.end - currentLogicalIndex() <= INITIAL_LOOKAHEAD
        ) {
          run(() => fillNative(), false);
        }
      },
      wrapRepeat() {
        run(() => {
          if (
            repeatMode.current !== 'all' ||
            filling.current ||
            !entriesRef.current.length
          )
            return;
          const index = currentLogicalIndex();
          // Native repeat handles queues that are fully materialized from index zero.
          if (canLoopNative()) return;
          if (index >= entriesRef.current.length - 1) loadAround(0, true);
        }, false);
      },
      restore(checkpoint) {
        if (!active.current || request.current || entriesRef.current.length)
          return;
        const songs = checkpoint.songs;
        if (
          checkpoint.providerKey !== providerKey &&
          songs.some((song) => song.providerPlayback)
        )
          return;
        run(async () => {
          await engine.prepare();
          if (!active.current || request.current || entriesRef.current.length)
            return;
          const restored = songs.map((song) =>
            entry(
              song.providerPlayback
                ? {
                    ...song,
                    providerPlayback: {
                      ...song.providerPlayback,
                      sessionId: Crypto.randomUUID(),
                    },
                  }
                : song,
            ),
          );
          const point =
            checkpoint.seconds > 0
              ? { index: checkpoint.index, seconds: checkpoint.seconds }
              : undefined;
          pendingResume.current = point;
          setResume(point);
          const restoredOrder = checkpoint.originalOrder?.map(
            (index) => restored[index]!.key,
          );
          originalOrder.current = restoredOrder;
          setShuffle(Boolean(restoredOrder));
          repeatMode.current = checkpoint.repeat ?? 'none';
          setRepeat(repeatMode.current);
          queueQuality.current = streamQuality;
          queueProviderKey.current = checkpoint.providerKey;
          update(restored);
          loadAround(checkpoint.index, false);
        });
      },
      artwork,
      refreshDownload,
      play,
      playEntry(key, mode = 'play') {
        const selected = ++selection.current;
        const queueRequest = request.current;
        run(async () => {
          await engine.prepare();
          if (
            !active.current ||
            selection.current !== selected ||
            request.current !== queueRequest
          )
            return;
          const index = entriesRef.current.findIndex(
            (entry) => entry.key === key,
          );
          const queued = entriesRef.current[index];
          if (!queued) return;
          clearResume();
          if (index >= window.current.start && index < window.current.end) {
            engine.skipTo(index - window.current.start);
            engine.metadata(metadata(queued));
            if (mode === 'play') engine.play();
          } else {
            // An explicit jump into the pending tail keeps the visible queue order.
            if (index >= nativeTarget()) deferredTail.current = 0;
            loadAround(index, mode === 'play' || latest.current.status.playing);
          }
        });
      },
      enqueue(input, position) {
        const songs: readonly QueueSong[] = 'id' in input ? [input] : input;
        if (!songs.length) return;
        run(async () => {
          if (!entriesRef.current.length)
            await offlineStore.ready().catch(() => undefined);
          if (!active.current) return;
          const queue = {
            entries: entriesRef.current,
            currentIndex: currentLogicalIndex(),
          };
          if (!queue.entries.length) queueQuality.current = streamQuality;
          if (songs.some((song) => song.providerPlayback))
            queueProviderKey.current = providerKey;
          const queued = songs.map((song) => entry(song));
          const index = queueInsertionIndex(queue, position);
          if (originalOrder.current) {
            const activeKey = queue.entries[queue.currentIndex]?.key;
            const baselineIndex =
              position === 'last'
                ? originalOrder.current.length
                : (activeKey ? originalOrder.current.indexOf(activeKey) : -1) +
                  1;
            originalOrder.current.splice(
              baselineIndex,
              0,
              ...queued.map((item) => item.key),
            );
          }
          if (filling.current && position === 'last')
            deferredTail.current += queued.length;
          if (index < window.current.end) {
            queued.forEach((entry, offset) =>
              engine.insert(
                source(entry),
                index + offset - window.current.start,
              ),
            );
            window.current.end += queued.length;
          }
          const next = [...queue.entries];
          next.splice(index, 0, ...queued);
          update(next);
          fillNative();
          const label =
            queued.length === 1
              ? queued[0]!.song.title
              : `${queued.length} songs`;
          const text = `${label} added to play ${position}.`;
          setFeedback({ text, key: queued[0]!.key });
          AccessibilityInfo.announceForAccessibility(text);
        });
      },
      remove(key) {
        run(() => {
          const entries = entriesRef.current;
          const index = entries.findIndex((entry) => entry.key === key);
          const removed = entries[index];
          if (!removed || index === currentLogicalIndex()) return;

          if (index < window.current.start) {
            window.current.start--;
            window.current.end--;
            setOffset(window.current.start);
          } else if (index < window.current.end) {
            engine.remove(index - window.current.start);
            window.current.end--;
          } else if (index >= nativeTarget()) {
            deferredTail.current--;
          }
          originalOrder.current = originalOrder.current?.filter(
            (entryKey) => entryKey !== key,
          );
          update(entries.filter((entry) => entry.key !== key));
          fillNative();
          AccessibilityInfo.announceForAccessibility(
            `${removed.song.title} removed from queue.`,
          );
        });
      },
      move(fromKey, toKey) {
        run(() => {
          const state = {
            entries: entriesRef.current,
            currentIndex: currentLogicalIndex(),
          };
          const from = state.entries.findIndex(({ key }) => key === fromKey);
          const to = state.entries.findIndex(({ key }) => key === toKey);
          if (
            from <= state.currentIndex ||
            to <= state.currentIndex ||
            from === to ||
            from >= state.entries.length ||
            to >= state.entries.length
          )
            return;
          const relativeFrom = from - window.current.start;
          const relativeTo = to - window.current.start;
          const moved = state.entries[from];
          if (!moved) return;
          if (from < window.current.end && to < window.current.end) {
            engine.move(source(moved), relativeFrom, relativeTo);
          } else if (from < window.current.end) {
            engine.remove(relativeFrom);
            window.current.end--;
          } else if (to < window.current.end) {
            engine.insert(source(moved), relativeTo);
            window.current.end++;
            if (
              filling.current &&
              window.current.end > state.entries.length - deferredTail.current
            ) {
              window.current.end--;
              engine.remove(window.current.end - window.current.start);
            }
          }
          update(moveUpcoming(state, from, to).entries);
          fillNative();
        });
      },
      pause() {
        resumePlay.current = false;
        engine.pause();
      },
      toggle() {
        run(async () => {
          await engine.prepare();
          if (!active.current) return;
          if (pendingResume.current) {
            resumePlay.current = !resumePlay.current;
            if (latest.current.status.failed)
              loadAround(pendingResume.current.index, false);
            return;
          }
          const { status, currentEntry } = latest.current;
          if (status.playing) engine.pause();
          else {
            if (currentEntry) engine.metadata(metadata(currentEntry));
            engine.play();
          }
        });
      },
      next() {
        run(() => {
          clearResume();
          fillNative();
          if (
            repeatMode.current === 'all' &&
            !filling.current &&
            !canLoopNative() &&
            currentLogicalIndex() === entriesRef.current.length - 1
          ) {
            loadAround(0, latest.current.status.playing);
          } else engine.next();
        });
      },
      previous() {
        run(() => {
          const position =
            pendingResume.current?.seconds ?? latest.current.status.currentTime;
          clearResume();
          if (position > 3) return engine.seek(0);
          const index = currentLogicalIndex();
          if (index > 0 && index === window.current.start)
            loadAround(index - 1, latest.current.status.playing);
          else if (
            index === 0 &&
            repeatMode.current === 'all' &&
            !filling.current
          )
            loadAround(
              entriesRef.current.length - 1,
              latest.current.status.playing,
            );
          else engine.previous();
        });
      },
      async prefetchUpcoming(signal) {
        const index = currentLogicalIndex();
        if (
          !onlineManager.isOnline() ||
          index < 0 ||
          !latest.current.status.playing
        )
          return;
        const upcoming = entriesRef.current.slice(index + 1, index + 3);
        const quality = queueQuality.current;
        for (const { song, key } of upcoming) {
          if (signal.aborted || currentLogicalIndex() !== index) break;
          if (
            song.providerPlayback ||
            offlineStore.localCopy(accountId, song.id)
          )
            continue;
          const ready = await prefetch.fetch(
            cacheKey(song),
            library.stream(song.id, quality),
            signal,
          );
          if (
            !ready ||
            signal.aborted ||
            currentLogicalIndex() !== index ||
            queueQuality.current !== quality
          )
            continue;
          const start = index + 1;
          const end = window.current.end;
          const tail = entriesRef.current.slice(start, end);
          if (!tail.some((item) => item.key === key)) continue;
          // The native adapter checks the current item before replacing future sources.
          engine.replaceUpcoming(
            index - window.current.start,
            tail.map(source),
          );
        }
      },
      seek(seconds) {
        run(() => {
          clearResume();
          return engine.seek(
            Math.max(0, Math.min(seconds, latest.current.status.duration)),
          );
        });
      },
    };
  }, [
    accountId,
    cache,
    engine,
    library,
    prefetch,
    providerKey,
    providers,
    streamQuality,
  ]);

  const { refillNative, refreshDownload } = actions;
  useEffect(
    () => offlineStore.subscribe(accountId, refreshDownload),
    [accountId, refreshDownload],
  );
  useEffect(() => {
    // React Native pauses JS timers when Android backgrounds the activity.
    // Native track changes keep a car-started playlist supplied with upcoming tracks.
    if (Platform.OS === 'android' && status.playing) refillNative();
  }, [nativeIndex, refillNative, status.playing]);

  useCarMedia(library, entries, actions, providerKey, currentArtists);
  const { restore, wrapRepeat, prefetchUpcoming } = actions;
  const nextKey = entries[currentIndex + 1]?.key;
  const followingKey = entries[currentIndex + 2]?.key;
  useEffect(() => {
    if (!status.playing || currentIndex < 0 || !nextKey) return;
    const controller = new AbortController();
    void prefetchUpcoming(controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, [currentIndex, nextKey, followingKey, prefetchUpcoming, status.playing]);
  useEffect(() => {
    if (status.finished && !status.playing && !status.buffering) wrapRepeat();
  }, [status.finished, status.playing, status.buffering, wrapRepeat]);
  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      playbackStorage.load(scope),
      offlineStore.ready().catch(() => undefined),
    ]).then(([checkpoint]) => {
      if (!cancelled && checkpoint) restore(checkpoint);
    });
    return () => {
      cancelled = true;
    };
  }, [restore, scope]);

  const position = resume?.seconds ?? status.currentTime;
  const checkpoint = useRef({
    shuffle,
    repeat,
    entries,
    currentIndex,
    position,
    playing: status.playing,
  });
  const lastSaved = useRef<
    | {
        entries: typeof entries;
        index: number;
        position: number;
        playing: boolean;
        at: number;
        shuffle: boolean;
        repeat: RepeatMode;
      }
    | undefined
  >(undefined);
  const saveCheckpoint = useCallback(
    (flush = false) => {
      const {
        entries,
        currentIndex: index,
        position,
        playing,
        shuffle,
        repeat,
      } = checkpoint.current;
      if (!entries[index] || !Number.isFinite(position) || position < 0) return;
      const last = lastSaved.current;
      const now = Date.now();
      const changedQueue =
        !last ||
        last.entries !== entries ||
        last.index !== index ||
        last.shuffle !== shuffle ||
        last.repeat !== repeat;
      if (
        !changedQueue &&
        last.position === position &&
        last.playing === playing
      )
        return;
      if (
        !flush &&
        !changedQueue &&
        last.playing === playing &&
        now - last.at < 5000
      )
        return;
      lastSaved.current = {
        entries,
        index,
        position,
        playing,
        shuffle,
        repeat,
        at: now,
      };
      const positions = shuffle
        ? new Map(entries.map(({ key }, position) => [key, position]))
        : undefined;
      playbackStorage.save(scope, {
        version: 1,
        providerKey: queueProviderKey.current,
        songs: entries.map(({ song }) => song),
        index,
        seconds: position,
        repeat,
        originalOrder: positions
          ? originalOrder.current?.flatMap((key) => {
              const position = positions.get(key);
              return position === undefined ? [] : [position];
            })
          : undefined,
      });
    },
    [scope],
  );

  useLayoutEffect(() => {
    checkpoint.current = {
      shuffle,
      repeat,
      entries,
      currentIndex,
      position,
      playing: status.playing,
    };
  }, [currentIndex, entries, position, repeat, shuffle, status.playing]);
  useEffect(() => {
    saveCheckpoint();
  }, [
    currentIndex,
    entries,
    position,
    repeat,
    saveCheckpoint,
    shuffle,
    status.playing,
  ]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') saveCheckpoint(true);
    });
    return () => subscription.remove();
  }, [saveCheckpoint]);
  const queueError =
    error ??
    (status.failed
      ? !onlineManager.isOnline()
        ? 'This track is unavailable offline. Connect or choose a download.'
        : current?.providerPlayback
          ? 'Provider playback failed. Check ZenSync and the stream:read permission on your API key.'
          : 'Could not play this track. Check your Navidrome connection.'
      : undefined);
  const quality = current ? sourceQuality.current.get(current) : undefined;
  const queue = useMemo(
    () => ({ entries, current, currentIndex, quality, error: queueError }),
    [entries, current, currentIndex, quality, queueError],
  );
  const logicalStatus = useMemo(
    () => ({
      ...status,
      currentIndex,
      currentTime: position,
      duration: status.duration || current?.duration || 0,
    }),
    [status, currentIndex, position, current?.duration],
  );
  const summary = useMemo(
    () => ({
      playing: status.playing,
      buffering: status.buffering,
      message: feedback?.text,
      shuffle,
      repeat,
    }),
    [status.playing, status.buffering, feedback?.text, repeat, shuffle],
  );
  return (
    <PlaybackActionsContext.Provider value={actions}>
      <PlaybackBusyContext.Provider value={busy}>
        <PlaybackQueueContext.Provider value={queue}>
          <PlaybackSummaryContext.Provider value={summary}>
            <PlaybackStatusContext.Provider value={logicalStatus}>
              {children}
            </PlaybackStatusContext.Provider>
          </PlaybackSummaryContext.Provider>
        </PlaybackQueueContext.Provider>
      </PlaybackBusyContext.Provider>
    </PlaybackActionsContext.Provider>
  );
}

export function usePlaybackQueue() {
  const value = useContext(PlaybackQueueContext);
  if (!value) throw new Error('PlaybackProvider is missing.');
  return value;
}

export function usePlaybackStatus() {
  const value = useContext(PlaybackStatusContext);
  if (!value) throw new Error('PlaybackProvider is missing.');
  return value;
}

export function usePlaybackSummary() {
  const value = useContext(PlaybackSummaryContext);
  if (!value) throw new Error('PlaybackProvider is missing.');
  return value;
}

export function usePlaybackBusy() {
  return useContext(PlaybackBusyContext);
}

export function usePlaybackActions() {
  const value = useContext(PlaybackActionsContext);
  if (!value) throw new Error('PlaybackProvider is missing.');
  return value;
}

export function usePlaybackArtwork() {
  return usePlaybackActions().artwork;
}
