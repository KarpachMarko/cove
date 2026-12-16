import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { PAGE_SIZE, type NavidromeClient } from '@cove/core';
import { useBrowse } from '../downloads/offline-library';
import type { AlbumOrder } from '../downloads/offline-catalog';
export type { AlbumOrder };
export function useAllSongs(enabled: boolean) {
  const { browse, prefix, options } = useBrowse();
  return useQuery({
    ...options,
    queryKey: [...prefix, 'all-songs'],
    queryFn: ({ signal }) => browse.allSongs(signal),
    enabled,
  });
}

export function albumPages(
  browse: Pick<NavidromeClient, 'albums'>,
  order: AlbumOrder,
  prefix: (string | number)[] = ['library'],
) {
  return infiniteQueryOptions({
    queryKey: [...prefix, 'albums', order],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => browse.albums(pageParam, signal, order),
    getNextPageParam: (last, pages) =>
      last.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
  });
}
export function useAlbums(enabled = true, order: AlbumOrder = 'newest') {
  const { browse, prefix, options } = useBrowse();
  return useInfiniteQuery({
    ...albumPages(browse, order, prefix),
    ...options,
    enabled,
  });
}
export function useArtists(enabled = true) {
  const { browse, prefix, options } = useBrowse();
  return useQuery({
    ...options,
    queryKey: [...prefix, 'artists'],
    queryFn: ({ signal }) => browse.artists(signal),
    enabled,
  });
}
export function usePlaylists(enabled = true) {
  const { browse, prefix, options } = useBrowse();
  return useQuery({
    ...options,
    queryKey: [...prefix, 'playlists'],
    queryFn: ({ signal }) => browse.playlists(signal),
    enabled,
  });
}
