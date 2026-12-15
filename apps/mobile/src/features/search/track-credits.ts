import { queryOptions } from '@tanstack/react-query';
import type { ProviderTrack, ZenSyncClient } from '@cove/core';

export function creditOptions(
  providers: Pick<ZenSyncClient, 'search'> | null,
  providerKey: string,
  track: ProviderTrack | undefined,
  visible: boolean,
) {
  return queryOptions({
    queryKey: ['providers', providerKey, 'track-credits', track?.target],
    enabled:
      !!providers &&
      visible &&
      track?.provider === 'deezer' &&
      !track.contributors?.length,
    queryFn: async ({ signal }) => {
      if (!providers || !track) return [];
      const { tracks } = await providers.search(track.target, 'deezer', signal);
      return (
        tracks.find((item) => item.target === track.target)?.contributors ?? []
      );
    },
    staleTime: Infinity,
    retry: false,
  });
}

// Display credits separately from the primary artist used for navigation and matching.
export function artistNames(track: ProviderTrack, details?: readonly string[]) {
  const names = track.contributors?.length
    ? track.contributors
    : (details ?? []);
  return [
    ...new Set(
      [track.artist, ...names].map((name) => name.trim()).filter(Boolean),
    ),
  ].join(', ');
}
