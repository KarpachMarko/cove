import { useEffect, useMemo } from 'react';
import type { NavidromeClient, PlaybackState, QueueEntry } from '@cove/core';
import type { AudioStatus } from '../../platform/audio.types';

function createReporter(library: NavidromeClient) {
  let timeline: boolean | undefined;
  let retryDiscoveryAt = 0;
  let pending = Promise.resolve();
  let active:
    | {
        entry: QueueEntry;
        playing: boolean;
        position: number;
        reportedAt: number;
      }
    | undefined;
  let finishedKey: string | undefined;

  function send(entry: QueueEntry, state: PlaybackState, position: number) {
    // Serialize transitions so the previous song's stop cannot arrive after the new start.
    pending = pending
      .then(async () => {
        if (timeline === undefined && Date.now() >= retryDiscoveryAt) {
          try {
            timeline = await library.supportsPlaybackReport();
          } catch {
            retryDiscoveryAt = Date.now() + 60_000;
          }
        }
        if (timeline) {
          await library.reportPlayback(entry.song.id, state, position);
          if (state === 'starting') {
            await library.reportPlayback(entry.song.id, 'playing', position);
          }
        } else if (state === 'starting' || state === 'playing') {
          await library.reportNowPlaying(entry.song.id);
        }
      })
      .catch(() => {
        // A failed status report must never interrupt audio.
      });
  }

  function stop() {
    if (!active) return;
    send(active.entry, 'stopped', active.position);
    active = undefined;
  }

  return {
    stop,
    update(entry: QueueEntry | undefined, status: AudioStatus) {
      if (active && entry?.key !== active.entry.key) stop();
      if (!entry) return;
      if (status.finished && !status.playing) {
        finishedKey = entry.key;
        stop();
        return;
      }
      if (status.playing) finishedKey = undefined;
      if (finishedKey === entry.key) return;
      const playing = status.playing && status.loaded && !status.buffering;
      const now = Date.now();
      if (!active) {
        if (!playing) return;
        active = {
          entry,
          playing,
          position: status.currentTime,
          reportedAt: now,
        };
        send(entry, 'starting', status.currentTime);
        return;
      }
      const seeked = Math.abs(active.position - status.currentTime) > 2;
      active.position = status.currentTime;
      if (
        playing !== active.playing ||
        seeked ||
        (playing && now - active.reportedAt >= 30_000)
      ) {
        active.playing = playing;
        active.reportedAt = now;
        send(entry, playing ? 'playing' : 'paused', status.currentTime);
      }
    },
  };
}

export function usePlaybackReporting(
  library: NavidromeClient,
  entry: QueueEntry | undefined,
  status: AudioStatus,
) {
  const reporter = useMemo(() => createReporter(library), [library]);
  useEffect(() => () => reporter.stop(), [reporter]);
  useEffect(() => reporter.update(entry, status), [reporter, entry, status]);
}
