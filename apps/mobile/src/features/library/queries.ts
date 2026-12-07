import {
  infiniteQueryOptions,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { PAGE_SIZE, type NavidromeClient } from '@cove/core';
import { useServices } from '../../app/session';
export function useAllSongs(enabled: boolean) {
  const { library } = useServices();
  return useQuery({
    queryKey: ['library', 'all-songs'],
    queryFn: ({ signal }) => library.allSongs(signal),
    enabled,
  });
}
export type AlbumOrder = NonNullable<Parameters<NavidromeClient['albums']>[2]>;

export function albumPages(library: NavidromeClient, order: AlbumOrder) {
  return infiniteQueryOptions({
    queryKey: ['library', 'albums', order],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      library.albums(pageParam, signal, order),
    getNextPageParam: (last, pages) =>
      last.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
  });
}
export function useAlbums(enabled = true, order: AlbumOrder = 'newest') {
  const { library } = useServices();
  return useInfiniteQuery({ ...albumPages(library, order), enabled });
}
export function useArtists(enabled = true) {
  const { library } = useServices();
  return useQuery({
    queryKey: ['library', 'artists'],
    queryFn: ({ signal }) => library.artists(signal),
    enabled,
  });
}
export function usePlaylists(enabled = true) {
  const { library } = useServices();
  return useQuery({
    queryKey: ['library', 'playlists'],
    queryFn: ({ signal }) => library.playlists(signal),
    enabled,
  });
}
