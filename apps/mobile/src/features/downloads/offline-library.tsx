import {
  createContext,
  useContext,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import { onlineManager, useQuery } from '@tanstack/react-query';
import { useServices, useSession } from '../../app/session';
import { Text } from '../../components/ui/text';
import { offlineStore } from '../../platform/offline-store';
import { offlineCatalog } from './offline-catalog';

const subscribe = onlineManager.subscribe.bind(onlineManager);
const online = () => onlineManager.isOnline();
const Offline = createContext<
  { catalog: ReturnType<typeof offlineCatalog>; version: number } | undefined
>(undefined);
export function OfflineLibrary({ children }: PropsWithChildren) {
  const connected = useSyncExternalStore(subscribe, online);
  const { session } = useSession();
  const account = session!.accountId!;
  const local = useQuery({
    queryKey: ['downloads', account, 'catalog'],
    enabled: !connected,
    networkMode: 'always',
    staleTime: 0,
    retry: false,
    queryFn: async () => ({
      songs: (await offlineStore.list(account)).map((copy) => copy.song),
      playlists: await offlineStore.playlists(account),
    }),
  });
  const value = useMemo(
    () =>
      connected
        ? undefined
        : {
            catalog: offlineCatalog(
              local.data?.songs ?? [],
              local.data?.playlists ?? [],
            ),
            version: local.dataUpdatedAt,
          },
    [connected, local.data, local.dataUpdatedAt],
  );
  return (
    <Offline.Provider value={value}>
      {!connected && (
        <Text
          accessibilityLiveRegion="polite"
          className="bg-secondary px-5 py-2 text-center"
          variant="caption"
        >
          {local.isError
            ? 'Could not read downloads.'
            : local.isPending
              ? 'Opening downloads…'
              : local.data.songs.length
                ? 'Offline · Showing downloaded music. Connect for online actions.'
                : 'Offline · Connect to download music.'}
        </Text>
      )}
      {children}
    </Offline.Provider>
  );
}
export function useBrowse() {
  const local = useContext(Offline);
  const services = useServices();
  return {
    ...services,
    offline: !!local,
    browse: local?.catalog ?? services.library,
    prefix: local ? ['offline', local.version] : ['library'],
    options: local
      ? { networkMode: 'always' as const, retry: false, gcTime: 0 }
      : {},
  };
}
