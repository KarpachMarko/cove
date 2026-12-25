import {
  offlineAccountId,
  rememberOfflineAccount,
} from '../platform/offline-account';
import { offlineStore } from '../platform/offline-store';
import { createContext, useContext, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import {
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { NavidromeClient, ZenSyncClient } from '@cove/core';
import type { Session } from '@cove/core';
import { credentials } from '../platform/credentials';
import { playbackStorage } from '../platform/playback-storage';
import { playbackScope } from '../features/playback/checkpoint-scope';
import { Loading, Notice, Screen } from '../components/ui/screen';

type SessionContextValue = {
  session: Session | null;
  connect: (session: Session) => Promise<void>;
  disconnect: () => Promise<void>;
};
const SessionContext = createContext<SessionContextValue | null>(null);
export function SessionProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [sessionOverride, setSessionOverride] = useState<
    Session | null | undefined
  >();
  const restored = useQuery({
    queryKey: ['credentials'],
    queryFn: async () => {
      const saved = await credentials.load();
      if (!saved || saved.accountId) return saved;
      const upgraded = {
        ...saved,
        accountId: await offlineAccountId(saved.navidrome),
      };
      await credentials.save(upgraded);
      return upgraded;
    },
    networkMode: 'always',
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
  });
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async (value: Session) => {
      const next = {
        ...value,
        accountId: value.accountId ?? (await offlineAccountId(value.navidrome)),
      };
      await credentials.save(next);
      offlineStore.open(next.accountId);
      setSessionOverride(next);
    },
  });
  const clear = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const current =
        sessionOverride === undefined ? restored.data : sessionOverride;
      // Record the existing UUID before removing the session, including for
      // installations that predate persistent offline accounts.
      if (current?.accountId) {
        await rememberOfflineAccount(current);
        await offlineStore.close(current.accountId);
      }
      try {
        await credentials.clear();
      } catch (error) {
        if (current?.accountId) offlineStore.open(current.accountId);
        throw error;
      }
      if (current)
        await playbackStorage
          .clear(playbackScope(current.navidrome))
          .catch(() => undefined);
      await queryClient.cancelQueries({
        predicate: (query) => query.queryKey[0] !== 'credentials',
      });
      queryClient.clear();
      setSessionOverride(null);
    },
  });
  if (restored.isPending && sessionOverride === undefined)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (restored.isError && sessionOverride === undefined)
    return (
      <Screen>
        <Notice
          title="Could not restore your connection"
          message={restored.error.message}
          retry={() => {
            void clear.mutateAsync();
          }}
        />
        {clear.error && (
          <Notice
            title="Could not reset storage"
            message={clear.error.message}
          />
        )}
      </Screen>
    );
  return (
    <SessionContext.Provider
      value={{
        session:
          sessionOverride === undefined
            ? (restored.data ?? null)
            : sessionOverride,
        connect: save.mutateAsync,
        disconnect: clear.mutateAsync,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
export function useSession() {
  const value = useContext(SessionContext);
  if (!value) throw new Error('SessionProvider is missing.');
  return value;
}
class LibraryClient extends NavidromeClient {
  constructor(
    connection: Session['navidrome'],
    private readonly account: string,
  ) {
    super(connection);
  }
  override artwork(id?: string, size?: number) {
    return onlineManager.isOnline()
      ? super.artwork(id, size)
      : offlineStore.artwork(this.account, id);
  }
}

export function useServices() {
  const { session } = useSession();
  const navidrome = session?.navidrome;
  const account = session?.accountId;
  const zensync = session?.zensync;
  const library = useMemo(
    () => (navidrome ? new LibraryClient(navidrome, account ?? '') : null),
    [navidrome, account],
  );
  const providers = useMemo(
    () => (zensync ? new ZenSyncClient(zensync) : null),
    [zensync],
  );
  if (!library) throw new Error('A connected session is required.');
  return {
    library,
    providers,
    providerKey: zensync?.id ?? zensync?.url ?? 'disconnected',
  };
}
