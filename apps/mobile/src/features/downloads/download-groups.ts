import { savePlaylistSnapshot } from './playlist-snapshot';
import type { NavidromeClient, Song } from '@cove/core';
import type { DownloadPreferences } from './download-preferences';
export type DownloadGroup = { songs: readonly Song[]; limit?: number };
export async function resolveGroups(
  account: string,
  library: NavidromeClient,
  preferences: DownloadPreferences,
  signal: AbortSignal,
) {
  if (preferences.all)
    return {
      groups: [{ songs: await library.allSongs(signal) }],
      failed: false,
    };
  const groups: DownloadGroup[] = [];
  let failed = false;
  const unlimited = preferences.sources.filter((source) => !source.limit);
  if (unlimited.length) {
    const result = await resolveSources(
      account,
      library,
      { ...preferences, sources: unlimited },
      signal,
    );
    groups.push({ songs: result.songs });
    failed = result.failed;
  }
  for (const source of preferences.sources) {
    if (!source.limit) continue;
    const result = await resolveSources(
      account,
      library,
      { ...preferences, sources: [source] },
      signal,
    );
    if (result.failed) failed = true;
    groups.push({ songs: result.songs, limit: source.limit });
  }
  return { groups, failed };
}
async function resolveSources(
  account: string,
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
        const playlist = await library.playlist(source.id, signal);
        await savePlaylistSnapshot(account, playlist);
        const { entry } = playlist;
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
