import type { PropsWithChildren } from 'react';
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
import { Loading, Notice, Screen } from '../../components/ui/screen';

export const downloadQualityKey = ['settings', 'download-quality'] as const;
export function useDownloadQuality() {
  return useQuery({
    queryKey: downloadQualityKey,
    queryFn: () => offlineStore.quality(),
    networkMode: 'always',
    staleTime: Infinity,
  });
}
export function useDownloads() {
  const { session } = useSession();
  const account = session?.accountId ?? '';
  const cache = useQueryClient();
  const { library } = useServices();
  const quality = useDownloadQuality();
  const queryKey = ['downloads', account] as const;
  const mutationKey = ['download', account] as const;
  const active = useIsMutating({ mutationKey });
  const saved = useQuery({
    queryKey,
    queryFn: () => offlineStore.list(account),
    networkMode: 'always',
    staleTime: 0,
    refetchInterval: active ? 2500 : false,
  });
  const transfers = useQuery({
    queryKey: ['transfers', account],
    queryFn: () => offlineStore.transfers(account),
    networkMode: 'always',
    refetchInterval: active ? 500 : false,
  });
  const refresh = () =>
    Promise.all([
      cache.invalidateQueries({ queryKey }),
      cache.invalidateQueries({ queryKey: ['transfers', account] }),
    ]);
  const batch = useMutation({
    mutationKey,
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
      for (const song of songs) {
        if (signal?.aborted) break;
        if (keepExisting && offlineStore.localCopy(account, song.id)) continue;
        await offlineStore.download(
          account,
          song,
          selected,
          library.stream(song.id, selected),
          {
            signal,
            keepExisting,
            watchNetwork: (block) => watchDownloadNetwork(account, block),
          },
        );
        // A disallowed connection applies to the whole batch. A subsequent sync
        // or explicit retry can pick it back up after the network changes.
        const transfer = offlineStore.transfer(account, song.id);
        if (transfer?.blockedByNetwork || transfer?.lowSpace) break;
      }
    },
    networkMode: 'always',
    onSettled: refresh,
  });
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
export function DownloadsReady({ children }: PropsWithChildren) {
  const { saved } = useDownloads();
  if (saved.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (saved.isError)
    return (
      <Screen>
        <Notice
          title="Could not open offline library"
          message="Your downloads could not be read."
          retry={() => {
            void saved.refetch();
          }}
        />
      </Screen>
    );
  return children;
}
