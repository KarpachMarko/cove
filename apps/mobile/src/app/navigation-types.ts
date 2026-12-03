import type { ProviderAlbum, ProviderArtist } from '@cove/core';

export type RootStackParams = {
  Home: undefined;
  Collection: {
    kind: 'songs' | 'albums' | 'artists' | 'playlists';
    title: string;
  };
  Album: { id: string; title: string };
  Artist: { id: string; title: string };
  ProviderAlbum: { album: ProviderAlbum };
  ProviderArtist: { artist: ProviderArtist };
  Playlist: { id: string; title: string };
  Connections: undefined;
};
export type TabParams = {
  Library: undefined;
  Search: undefined;
};
