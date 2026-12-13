import { watchDownloadNetwork } from './download-network';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { Song } from '@cove/core';
import { useServices, useSession } from '../../app/session';
import { offlineStore } from '../../platform/offline-store';

export const downloadQualityKey = ['settings', 'download-quality'] as const;
export function useDownloadQuality() {
  return useQuery({
    queryKey: downloadQualityKey,
    queryFn: () => offlineStore.quality(),
    networkMode: 'always',
    staleTime: Infinity,
  });
}
function useRefreshDownloads(account: string) {
  const cache = useQueryClient();
  return () =>
    Promise.all([
      cache.invalidateQueries({ queryKey: ['downloads', account] }),
      cache.invalidateQueries({ queryKey: ['transfers', account] }),
    ]);
}

export function useDownloadBatch() {
  const { session } = useSession();
  const account = session?.accountId ?? '';
  const { library } = useServices();
  const quality = useDownloadQuality();
  const refresh = useRefreshDownloads(account);
  return useMutation({
    mutationKey: ['download', account],
    mutationFn: async ({
      songs,
      signal,
      keepExisting,
    }: {
      songs: readonly Song[];
      signal?: AbortSignal;
      keepExisting?: boolean;
    }) => {
      const selected = quality.data ?? (await offlineStore.quality());
      if (signal?.aborted) return;
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        // Automatic sync can include the entire catalog, even when every song
        // is already downloaded. Keep that work out of a single JS turn.
        const batchSize = signal ? 32 : Math.max(1, songs.length);
        for (let start = 0; start < songs.length; start += batchSize) {
          if (start > 0) await new Promise((resolve) => setTimeout(resolve, 0));
          if (controller.signal.aborted) break;
          await Promise.all(
            songs.slice(start, start + batchSize).map(async (song) => {
              if (keepExisting && offlineStore.localCopy(account, song.id))
                return;
              await offlineStore.download(
                account,
                song,
                selected,
                library.stream(song.id, selected),
                {
                  signal: controller.signal,
                  keepExisting,
                  watchNetwork: (block) => watchDownloadNetwork(account, block),
                },
              );
              // Stop remaining transfers when the entire batch is blocked.
              const transfer = offlineStore.transfer(account, song.id);
              if (transfer?.blockedByNetwork || transfer?.lowSpace) abort();
            }),
          );
        }
      } finally {
        signal?.removeEventListener('abort', abort);
      }
    },
    networkMode: 'always',
    onSettled: refresh,
  });
}

export function useDownloads() {
  const { session } = useSession();
  const account = session?.accountId ?? '';
  const mutationKey = ['download', account] as const;
  const active = useIsMutating({ mutationKey });
  const refresh = useRefreshDownloads(account);
  const saved = useQuery({
    queryKey: ['downloads', account],
    queryFn: () => offlineStore.list(account),
    networkMode: 'always',
    staleTime: Infinity,
    refetchInterval: active ? 2500 : false,
  });
  const transfers = useQuery({
    queryKey: ['transfers', account],
    queryFn: async () => {
      await offlineStore.ready();
      return offlineStore.transfers(account);
    },
    networkMode: 'always',
    refetchInterval: active ? 500 : false,
  });
  const batch = useDownloadBatch();
  const download = useMutation({
    mutationKey,
    mutationFn: async (song: Song) => batch.mutateAsync({ songs: [song] }),
    networkMode: 'always',
  });
  const remove = useMutation({
    mutationFn: (song: string) => offlineStore.remove(account, song),
    networkMode: 'always',
    onSettled: refresh,
  });
  return {
    saved,
    transfers: transfers.data ?? [],
    download,
    batch,
    remove,
    cancel(song: string) {
      offlineStore.cancel(account, song);
      void refresh();
    },
  };
}
