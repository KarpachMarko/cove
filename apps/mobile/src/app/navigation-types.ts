import type { ProviderAlbum, ProviderArtist, Song } from '@cove/core';

export type RootStackParams = {
  Home: undefined;
  Downloaded: undefined;
  ReplaceSong: { song: Song };
  AutoDownloads: undefined;
  DownloadSources: { kind: 'album' | 'artist' | 'playlist' };
  Collection: {
    kind: 'songs' | 'albums' | 'artists' | 'playlists';
    title: string;
  };
  Album: { id: string; title: string };
  Artist: { id?: string; title: string };
  ProviderSearch: { query: string };
  ProviderAlbum: { album: ProviderAlbum };
  ProviderArtist: { artist: ProviderArtist };
  Playlist: { id: string; title: string };
  Connections: undefined;
};
export type TabParams = {
  Library: undefined;
  Search: undefined;
};
