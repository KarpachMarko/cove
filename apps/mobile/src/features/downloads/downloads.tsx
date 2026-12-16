import { downloadGroups } from './download-batch';
import type { DownloadGroup } from './download-groups';
import { scheduleRecovery } from './background-downloads';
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
    mutationFn: async (
      request: ({ songs: readonly Song[] } | { groups: DownloadGroup[] }) & {
        signal?: AbortSignal;
        keepExisting?: boolean;
      },
    ) => {
      const selected = quality.data ?? (await offlineStore.quality());
      const groups =
        'groups' in request ? request.groups : [{ songs: request.songs }];
      void scheduleRecovery().catch(() => undefined);
      await downloadGroups(
        account,
        library,
        groups,
        selected,
        request.keepExisting,
        request.signal,
      );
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
    refetchOnWindowFocus: 'always',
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
