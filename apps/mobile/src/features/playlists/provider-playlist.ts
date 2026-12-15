import type { QueryClient } from '@tanstack/react-query';
import {
  libraryMatch,
  ServiceError,
  PAGE_SIZE,
  type NavidromeClient,
  type ProviderTrack,
  type Song,
  type ZenSyncClient,
} from '@cove/core';
import type { PlaylistPosition } from './playlist-position';

type Library = Pick<NavidromeClient, 'search'>;
async function lookup(
  library: Library,
  track: ProviderTrack,
  signal: AbortSignal,
) {
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { song } = await library.search(track.title, offset, signal);
    const match = libraryMatch(track, song);
    if (match || song.length < PAGE_SIZE) return match;
  }
}

class Pending extends Error {}
const failed = new Set([
  'failed',
  'declined',
  'withdrawn',
  'cancelled',
  'blocked',
  'superseded',
]);

export async function resolveRecording({
  cache,
  library,
  providers,
  providerKey,
  track,
  request,
  progress,
}: {
  cache: QueryClient;
  library: Library;
  providers: Pick<ZenSyncClient, 'requests'> | null;
  providerKey: string;
  track: ProviderTrack;
  request: () => Promise<{ id: string }>;
  progress: (message: string) => void;
}): Promise<Song> {
  const key = ['providers', providerKey, 'recording', track.target];
  progress('Checking Navidrome…');
  const existing = await cache.fetchQuery({
    queryKey: [...key, 'lookup'],
    staleTime: 0,
    retry: false,
    networkMode: 'always',
    queryFn: async ({ signal }) =>
      (await lookup(library, track, signal)) ?? null,
  });
  if (existing) return existing;
  if (!providers) throw new Error('Connect ZenSync to acquire this track.');
  progress('Requesting acquisition from ZenSync…');
  const { id } = await request();
  // The account cache is discarded on disconnect, including during a POST.
  if (!cache.getQueryState([...key, 'lookup']))
    throw new Error('Session ended.');
  let indexing = false;
  let canReadStatus = true;
  progress('Waiting for ZenSync to acquire the track…');
  const song = await cache.fetchQuery({
    queryKey: [...key, id],
    staleTime: 0,
    networkMode: 'always',
    retry: (count, error) => error instanceof Pending && count < 60,
    retryDelay: 5000,
    queryFn: async ({ signal }) => {
      if (!indexing && canReadStatus) {
        const requests = await providers
          .requests(signal)
          .catch((error: unknown) => {
            if (!(error instanceof ServiceError && error.status === 403))
              throw error;
            canReadStatus = false;
            progress(
              'Waiting for Navidrome. ZenSync status requires requests:read.',
            );
            return [];
          });
        const state = requests.find((item) => item.id === id)?.state;
        if (state && failed.has(state))
          throw new Error(
            `ZenSync acquisition ${state}. Check the request in ZenSync.`,
          );
        if (state === 'completed' || state === 'available') {
          indexing = true;
          progress('Waiting for Navidrome to index the track…');
        } else if (state) {
          progress(
            state === 'awaiting_approval'
              ? 'Waiting for approval in ZenSync…'
              : 'Waiting for ZenSync to acquire the track…',
          );
        }
        // ZenSync only returns the latest 200 requests. An absent receipt
        // is not proof of failure; still check Navidrome for the recording.
        if (state && !indexing)
          throw new Pending(
            'ZenSync acquisition is still pending. Retry to check again.',
          );
      }
      const match = await lookup(library, track, signal);
      if (!match)
        throw new Pending(
          indexing
            ? 'Navidrome did not index a matching recording in time. Retry to check again.'
            : 'Could not confirm ZenSync acquisition. Retry to check again.',
        );
      return match;
    },
  });
  void cache.invalidateQueries({ queryKey: ['library', 'all-songs'] });
  void cache.invalidateQueries({ queryKey: ['library', 'search'] });
  void cache.invalidateQueries({ queryKey: ['library', 'provider-matches'] });
  return song;
}

// A previous POST may have succeeded even when its response was lost.
// Run this read and write together inside the shared playlist mutation scope.
export async function ensurePlaylistSong(
  library: Pick<
    NavidromeClient,
    'playlist' | 'savePlaylistOrder' | 'addPlaylistSong'
  >,
  playlistId: string,
  songId: string,
  position: PlaylistPosition,
) {
  const { entry } = await library.playlist(playlistId);
  if (entry.some((song) => song.id === songId)) return;
  if (position === 'top')
    return library.savePlaylistOrder(playlistId, [
      songId,
      ...entry.map((song) => song.id),
    ]);
  return library.addPlaylistSong(playlistId, songId, position);
}
