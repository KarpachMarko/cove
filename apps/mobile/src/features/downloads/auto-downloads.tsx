import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import type { NetInfoState } from '@react-native-community/netinfo';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import type { NavidromeClient, Song } from '@cove/core';
import { useServices, useSession } from '../../app/session';
import { downloadAllowed } from './download-network';
import type { DownloadPreferences } from './download-preferences';
import { useDownloadPreferences } from './use-download-preferences';
import { useDownloadBatch } from './downloads';

async function resolveSources(
  library: NavidromeClient,
  preferences: DownloadPreferences,
  signal: AbortSignal,
) {
  const songs = new Map<string, Song>();
  const albumIds = new Set<string>();
  let failed = false;

  // Keep the reachable sources even when an album or playlist has been removed.
  async function trySource(read: () => Promise<void>) {
    try {
      await read();
    } catch (error) {
      if (signal.aborted) throw error;
      failed = true;
    }
  }

  for (const source of preferences.sources) {
    if (source.kind === 'album') {
      albumIds.add(source.id);
      continue;
    }
    await trySource(async () => {
      if (source.kind === 'artist') {
        const { album } = await library.artist(source.id, signal);
        for (const item of album) albumIds.add(item.id);
      } else {
        const { entry } = await library.playlist(source.id, signal);
        for (const song of entry) songs.set(song.id, song);
      }
    });
  }
  for (const id of albumIds) {
    await trySource(async () => {
      const { song } = await library.album(id, signal);
      for (const track of song) songs.set(track.id, track);
    });
  }
  return { songs: [...songs.values()], failed };
}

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
      if (request.all)
        return { songs: await library.allSongs(signal), failed: false };
      return resolveSources(library, request, signal);
    },
    enabled: ready,
    refetchInterval: ready && !active ? 5 * 60_000 : false,
    refetchOnMount: !active,
    refetchOnWindowFocus: false,
    networkMode: 'always',
    staleTime: 60_000,
  });
  return { catalog, configured, allowed, ready };
}

export function AutoDownloads() {
  const { catalog, ready } = useAutoDownloadStatus();
  const { mutate } = useDownloadBatch();
  const { data, dataUpdatedAt } = catalog;
  useEffect(() => {
    if (!ready || !data?.songs.length) return;
    const controller = new AbortController();
    mutate({
      songs: data.songs,
      signal: controller.signal,
      keepExisting: true,
    });
    return () => controller.abort();
  }, [ready, data, dataUpdatedAt, mutate]);
  return null;
}
