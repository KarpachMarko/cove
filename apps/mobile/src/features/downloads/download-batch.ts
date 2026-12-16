import type { NavidromeClient } from '@cove/core';
import { offlineStore } from '../../platform/offline-store';
import { watchDownloadNetwork } from './download-network';
import type { DownloadGroup } from './download-groups';
import type { DownloadQuality } from './download-model';

export async function downloadGroups(
  account: string,
  library: NavidromeClient,
  groups: DownloadGroup[],
  quality: DownloadQuality,
  keepExisting?: boolean,
  signal?: AbortSignal,
) {
  if (signal?.aborted) return;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    for (const group of groups) {
      const songs = [
        ...new Map(group.songs.map((song) => [song.id, song])).values(),
      ];
      let remaining = group.limit;
      if (remaining !== undefined) {
        const ids = new Set(songs.map((song) => song.id));
        for (const copy of await offlineStore.list(account))
          if (ids.has(copy.song.id)) remaining -= copy.bytes;
      }
      // A capped source admits one track at a time, including streams without a known length.
      const size = group.limit ? 1 : signal ? 32 : Math.max(songs.length, 1);
      for (let start = 0; start < songs.length; start += size) {
        if (start > 0) await new Promise((resolve) => setTimeout(resolve, 0));
        if (controller.signal.aborted) return;
        if (remaining !== undefined && remaining <= 0) break;
        await Promise.all(
          songs.slice(start, start + size).map(async (song) => {
            if (keepExisting && offlineStore.localCopy(account, song.id))
              return;
            await offlineStore.download(
              account,
              song,
              quality,
              library.stream(song.id, quality),
              {
                signal: controller.signal,
                keepExisting,
                maxBytes: remaining,
                recoverable: !signal,
                artwork: library.artwork(song.coverArt, 480),
                watchNetwork: (block) => watchDownloadNetwork(account, block),
              },
            );
            if (remaining !== undefined)
              remaining -=
                offlineStore.localCopy(account, song.id)?.copy.bytes ?? 0;
            const transfer = offlineStore.transfer(account, song.id);
            if (transfer?.blockedByNetwork || transfer?.lowSpace) abort();
          }),
        );
      }
    }
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}
