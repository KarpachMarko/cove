import { resolveGroups } from './download-groups';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type { NetInfoState } from '@react-native-community/netinfo';
import { useIsMutating, useQuery } from '@tanstack/react-query';

import { useServices, useSession } from '../../app/session';
import { downloadAllowed, watchDownloadNetwork } from './download-network';
import { offlineStore } from '../../platform/offline-store';

import { useDownloadPreferences } from './use-download-preferences';
import { useDownloadBatch } from './downloads';

export function useAutoDownloadStatus() {
  const { settings } = useDownloadPreferences();
  const { library } = useServices();
  const { session } = useSession();
  const active = useIsMutating({
    mutationKey: ['download', session?.accountId ?? ''],
  });
  const [network, setNetwork] = useState<NetInfoState>();
  const [foreground, setForeground] = useState(false);
  useEffect(() => NetInfo.addEventListener(setNetwork), []);
  useEffect(() => {
    let idle: number | undefined;
    const update = (state: typeof AppState.currentState) => {
      if (idle !== undefined) cancelIdleCallback(idle);
      if (state === 'active') {
        idle = requestIdleCallback(() => setForeground(true), { timeout: 500 });
      } else {
        idle = undefined;
        setForeground(false);
      }
    };
    const subscription = AppState.addEventListener('change', update);
    update(AppState.currentState);
    return () => {
      subscription.remove();
      if (idle !== undefined) cancelIdleCallback(idle);
    };
  }, []);
  const preferences = settings.data;
  const configured = Boolean(
    preferences && (preferences.all || preferences.sources.length),
  );
  const allowed = Boolean(
    network && preferences && downloadAllowed(network, preferences.network),
  );
  const ready = configured && allowed && foreground;
  const catalog = useQuery({
    queryKey: [
      'library',
      'automatic-downloads',
      preferences?.all,
      preferences?.all ? [] : preferences?.sources,
    ],
    queryFn: async ({ signal }) => {
      const request = preferences!;
      return resolveGroups(session!.accountId!, library, request, signal);
    },
    enabled: ready,
    refetchInterval: ready && !active ? 5 * 60_000 : false,
    refetchOnMount: !active,
    refetchOnWindowFocus: false,
    networkMode: 'always',
    staleTime: 60_000,
  });
  return { catalog, configured, allowed, ready, foreground };
}

export function AutoDownloads() {
  const { catalog, ready, allowed, foreground } = useAutoDownloadStatus();
  const { session } = useSession();
  const account = session!.accountId!;
  const { library } = useServices();
  // Backfill older downloads and artwork that failed independently of the audio.
  useQuery({
    queryKey: ['download-artwork', account],
    enabled: allowed && foreground,
    staleTime: 60 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const controller = new AbortController();
      const abort = () => controller.abort();
      signal.addEventListener('abort', abort, { once: true });
      const stop = await watchDownloadNetwork(account, abort);
      try {
        const ids = new Set(
          (await offlineStore.list(account)).map((copy) => copy.song.coverArt),
        );
        for (const id of ids) {
          if (signal.aborted || controller.signal.aborted) break;
          if (!id || offlineStore.artwork(account, id)) continue;
          const url = library.artwork(id, 480);
          if (url)
            await offlineStore
              .saveCover(account, id, url, controller.signal)
              .catch(() => undefined);
        }
        return true;
      } finally {
        stop();
        signal.removeEventListener('abort', abort);
      }
    },
  });
  const { mutate } = useDownloadBatch();
  const { data, dataUpdatedAt } = catalog;
  useEffect(() => {
    if (!ready || !data?.groups.length) return;
    const controller = new AbortController();
    mutate({
      groups: data.groups,
      signal: controller.signal,
      keepExisting: true,
    });
    return () => controller.abort();
  }, [ready, data, dataUpdatedAt, mutate]);
  return null;
}
