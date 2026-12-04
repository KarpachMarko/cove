import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSession } from '../../app/session';
import { downloadNetworkChanged } from './download-network';
import { offlineStore } from '../../platform/offline-store';
import type { DownloadPreferences } from './download-preferences';

export function useDownloadPreferences() {
  const { session } = useSession();
  const account = session?.accountId ?? '';
  const cache = useQueryClient();
  const queryKey = ['settings', 'downloads', account] as const;
  const settings = useQuery({
    queryKey,
    queryFn: () => offlineStore.preferences(account),
    networkMode: 'always',
    staleTime: Infinity,
  });
  const save = useMutation({
    networkMode: 'always',
    scope: { id: `download-settings:${account}` },
    mutationFn: (next: DownloadPreferences) =>
      offlineStore.savePreferences(account, next),
    onSuccess: (_, next) => {
      cache.setQueryData(queryKey, next);
      downloadNetworkChanged(account);
    },
  });
  return { settings, save };
}
