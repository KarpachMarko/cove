import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import { AccessibilityInfo } from 'react-native';
import * as Crypto from 'expo-crypto';
import { insertQueue, moveUpcoming, shuffled } from '@cove/core';
import type {
  ProviderTrack,
  QueueEntry,
  QueueSong,
  Song,
  StreamQuality,
} from '@cove/core';
import { useAudioEngine } from '../../platform/audio';
import type { AudioStatus, AudioTrack } from '../../platform/audio.types';
import { useServices } from '../../app/session';
import { usePlaybackReporting } from './use-playback-reporting';
import { useStreamQuality } from '../connection/stream-quality-settings';

type ExtendQueue = (
  signal: AbortSignal,
  append: (songs: readonly Song[]) => void,
) => Promise<void>;
type SeedQueue = (signal: AbortSignal) => Promise<readonly Song[]>;
const INITIAL_LOOKAHEAD = 4;
const HISTORY = 8;
const APPEND_BATCH = 8;

type PlaybackQueue = {
  entries: readonly QueueEntry[];
  current?: QueueSong;
  currentIndex: number;
  played: readonly QueueEntry[];
  error?: string;
};
type PlaybackSummary = {
  playing: boolean;
  buffering: boolean;
  message?: string;
};
type PlaybackActions = {
  artwork: (song: QueueSong, size?: number) => string | undefined;
  playProvider: (track: ProviderTrack) => void;
  play: (
    songs: readonly QueueSong[] | SeedQueue,
    start?: number,
    shuffle?: boolean,
    extend?: ExtendQueue,
  ) => void;
  enqueue: (song: Song, position: 'next' | 'last') => void;
  move: (fromKey: string, toKey: string) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
};
const PlaybackQueueContext = createContext<PlaybackQueue | null>(null);
const PlaybackStatusContext = createContext<AudioStatus | null>(null);
const PlaybackSummaryContext = createContext<PlaybackSummary | null>(null);
const PlaybackBusyContext = createContext(false);
const PlaybackActionsContext = createContext<PlaybackActions | null>(null);
export function PlaybackProvider({ children }: PropsWithChildren) {
  const { library, providers } = useServices();
  const { engine, status } = useAudioEngine();
  const { data: streamQuality = 'server' } = useStreamQuality();
  const queueQuality = useRef<StreamQuality>(streamQuality);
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
  const request = useRef<AbortController | null>(null);
  const refill = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Play-last items follow the rest of a library that is still being paged in.
  const deferredTail = useRef(0);
  const filling = useRef(false);
  const currentIndex =
    entries.length && status.currentIndex >= 0
      ? offset + status.currentIndex
      : -1;
  const currentEntry = entries[currentIndex];
  const current = currentEntry?.song;
  usePlaybackReporting(
    library,
    current?.providerPlayback ? undefined : currentEntry,
    status,
  );
  const [listened, setListened] = useState<
    readonly (QueueEntry & { occurrenceKey: string })[]
  >([]);
  const lastListenedKey = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!currentEntry || !status.playing || !status.loaded || status.buffering)
      return;
    if (currentEntry.key === lastListenedKey.current) return;
    lastListenedKey.current = currentEntry.key;
    const visit = {
      ...currentEntry,
      occurrenceKey: currentEntry.key,
      key: Crypto.randomUUID(),
    };
    setListened((history) => [...history, visit]);
  }, [currentEntry, status.playing, status.loaded, status.buffering]);
  const played = useMemo(
    () =>
      currentEntry?.key === listened.at(-1)?.occurrenceKey && listened.length
        ? listened.slice(0, -1)
        : listened,
    [currentEntry?.key, listened],
  );
  const latest = useRef({ status, current });
  useLayoutEffect(() => {
    latest.current = { status, current };
  }, [status, current]);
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
    };
  }, [engine]);
  useEffect(() => {
    if (!current) return;
    try {
      engine.metadata({
        title: current.title,
        artist: current.artist,
        album: current.album,
        artwork: current.providerPlayback
          ? current.providerPlayback.track.artwork
          : library.artwork(current.coverArt),
      });
    } catch {
      setError('System playback controls are unavailable.');
    }
  }, [current, engine, library]);
  const actions = useMemo<PlaybackActions>(() => {
    function artwork(song: QueueSong, size?: number) {
      return song.providerPlayback
        ? song.providerPlayback.track.artwork
        : library.artwork(song.coverArt, size);
    }
    function source(song: QueueSong): AudioTrack {
      const provider = song.providerPlayback;
      if (provider && !providers) throw new Error('Connect ZenSync first.');
      const media =
        provider && providers
          ? providers.stream(provider.track, provider.sessionId)
          : { uri: library.stream(song.id, queueQuality.current) };
      return { ...media, title: song.title };
    }
    function metadata(song: QueueSong) {
      return {
        title: song.title,
        artist: song.artist,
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
      const end = Math.min(window.current.end + limit, target);
      while (window.current.end < end) {
        const queued = entriesRef.current[window.current.end];
        if (!queued) break;
        engine.append(source(queued.song));
        window.current.end++;
      }
      scheduleRefill();
    }
    function loadAround(index: number, play: boolean) {
      stopRefill();
      const start = Math.max(0, index - HISTORY);
      const end = Math.min(index + INITIAL_LOOKAHEAD, nativeTarget());
      const tracks = entriesRef.current.slice(start, end);
      window.current = { start, end };
      setOffset(start);
      engine.load(
        tracks.map(({ song }) => source(song)),
        index - start,
      );
      const selected = entriesRef.current[index];
      if (selected) engine.metadata(metadata(selected.song));
      if (play) engine.play();
      scheduleRefill();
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
          await engine.prepare();
          if (controller.signal.aborted) return;
          const ordered = shuffle ? shuffled(seed) : seed;
          const index = shuffle
            ? 0
            : Math.max(0, Math.min(start, ordered.length - 1));
          filling.current = Boolean(extend);
          deferredTail.current = 0;
          queueQuality.current = streamQuality;
          update(ordered.map(entry));
          loadAround(index, true);
          setBusy(false);
          if (extend) {
            try {
              await extend(controller.signal, (added) => {
                if (controller.signal.aborted || !added.length) return;
                const existing = entriesRef.current;
                const end = existing.length - deferredTail.current;
                update([
                  ...existing.slice(0, end),
                  ...added.map(entry),
                  ...existing.slice(end),
                ]);
                fillNative();
              });
            } finally {
              if (!controller.signal.aborted) {
                filling.current = false;
                deferredTail.current = 0;
                fillNative();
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
      artwork,
      playProvider(track) {
        play([
          {
            id: track.target,
            title: track.title,
            artist: track.artist,
            album: track.album,
            duration: track.duration,
            providerPlayback: { track, sessionId: Crypto.randomUUID() },
          },
        ]);
      },
      play,
      enqueue(song, position) {
        run(() => {
          const queue = {
            entries: entriesRef.current,
            currentIndex: currentLogicalIndex(),
          };
          if (!queue.entries.length) queueQuality.current = streamQuality;
          const queued = entry(song);
          const index =
            position === 'next'
              ? Math.max(0, queue.currentIndex + 1)
              : queue.entries.length;
          if (filling.current && position === 'last') deferredTail.current++;
          if (index < window.current.end) {
            engine.insert(source(song), index - window.current.start);
            window.current.end++;
          }
          update(insertQueue(queue, queued, position).entries);
          fillNative();
          const text = `${song.title} added to play ${position}.`;
          setFeedback({ text, key: queued.key });
          AccessibilityInfo.announceForAccessibility(text);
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
            engine.move(source(moved.song), relativeFrom, relativeTo);
          } else if (from < window.current.end) {
            engine.remove(relativeFrom);
            window.current.end--;
          } else if (to < window.current.end) {
            engine.insert(source(moved.song), relativeTo);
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
      toggle() {
        run(async () => {
          await engine.prepare();
          if (!active.current) return;
          const { status, current } = latest.current;
          if (status.playing) engine.pause();
          else {
            if (current) engine.metadata(metadata(current));
            engine.play();
          }
        });
      },
      next() {
        run(() => {
          fillNative();
          engine.next();
        });
      },
      previous() {
        run(() => {
          if (latest.current.status.currentTime > 3) return engine.seek(0);
          const index = currentLogicalIndex();
          if (index > 0 && index === window.current.start)
            loadAround(index - 1, latest.current.status.playing);
          else engine.previous();
        });
      },
      seek(seconds) {
        run(() =>
          engine.seek(
            Math.max(0, Math.min(seconds, latest.current.status.duration)),
          ),
        );
      },
    };
  }, [engine, library, providers, streamQuality]);
  const queueError =
    error ??
    (status.failed
      ? current?.providerPlayback
        ? 'Provider playback failed. Check ZenSync and the stream:read permission on your API key.'
        : 'Could not play this track. Check your Navidrome connection.'
      : undefined);
  const queue = useMemo(
    () => ({ entries, current, currentIndex, played, error: queueError }),
    [entries, current, currentIndex, played, queueError],
  );
  const logicalStatus = useMemo(
    () => ({ ...status, currentIndex }),
    [status, currentIndex],
  );
  const summary = useMemo(
    () => ({
      playing: status.playing,
      buffering: status.buffering,
      message: feedback?.text,
    }),
    [status.playing, status.buffering, feedback?.text],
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
