import { useQuery } from '@tanstack/react-query';
import { PAGE_SIZE, type ProviderAlbum, type ProviderName } from '@cove/core';
import { useServices } from '../../app/session';
import { albumRows } from './provider-playback';

export function useCatalog(target: string, provider: ProviderName) {
  const { providers, providerKey } = useServices();
  return useQuery({
    queryKey: ['providers', providerKey, 'catalog', target],
    queryFn: ({ signal }) => {
      if (!providers) throw new Error('Connect ZenSync in Settings.');
      return providers.search(target, provider, signal);
    },
  });
}

export function useLibrarySongs(query: string) {
  const { library } = useServices();
  return useQuery({
    queryKey: ['library', 'provider-matches', query],
    enabled: !!query,
    queryFn: async ({ signal }) => {
      const songs = [];
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const page = await library.search(query, offset, signal);
        songs.push(...page.song);
        if (page.song.length < PAGE_SIZE) return songs;
      }
    },
  });
}

export function useProviderAlbum(album: ProviderAlbum) {
  const catalog = useCatalog(album.target, album.provider);
  const library = useLibrarySongs(album.title);
  const rows = albumRows(album, catalog.data?.tracks ?? [], library.data ?? []);
  return { catalog, rows, matching: library.isLoading };
}
