import {
  PAGE_SIZE,
  type AlbumDetail,
  type NavidromeClient,
  type ArtistDetail,
  type PlaylistDetail,
  type Song,
} from '@cove/core';
import type { SavedPlaylist } from './download-model';

export type AlbumOrder = NonNullable<Parameters<NavidromeClient['albums']>[2]>;

function available<T>(value: T | undefined) {
  if (!value)
    throw new Error('This music is not downloaded. Reconnect to open it.');
  return value;
}

const normalize = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function offlineCatalog(songs: Song[], snapshots: SavedPlaylist[]) {
  const tracks = new Map(songs.map((song) => [song.id, song]));
  const albums = new Map<string, AlbumDetail>();
  const artists = new Map<string, ArtistDetail>();
  const releases = new Map<string, Set<AlbumDetail>>();
  for (const song of songs) {
    const artistId = song.artistId || JSON.stringify(['artist', song.artist]);
    const id = song.albumId || JSON.stringify(['album', artistId, song.album]);
    let album = albums.get(id);
    if (!album) {
      album = {
        id,
        name: song.album || 'Unknown album',
        artist: song.artist,
        artistId,
        coverArt: song.coverArt,
        songCount: 0,
        song: [],
      };
      albums.set(id, album);
    }
    album.song.push(song);
    album.songCount++;
    if (!artists.has(artistId)) {
      artists.set(artistId, {
        id: artistId,
        name: song.artist,
        coverArt: song.coverArt,
        albumCount: 0,
        album: [],
      });
      releases.set(artistId, new Set());
    }
    releases.get(artistId)!.add(album);
  }
  for (const artist of artists.values()) {
    artist.album = [...releases.get(artist.id)!];
    artist.albumCount = artist.album.length;
  }
  for (const album of albums.values())
    album.song.sort(
      (a, b) =>
        (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
        (a.track ?? 0) - (b.track ?? 0),
    );
  const playlists = new Map<string, PlaylistDetail>();
  for (const { id, name, ids } of snapshots) {
    const entry = ids.flatMap((id) => tracks.get(id) ?? []);
    if (entry.length)
      playlists.set(id, {
        id,
        name,
        entry,
        owner: '',
        readonly: true,
        songCount: entry.length,
      });
  }
  const byName = (a: { name: string }, b: { name: string }) =>
    a.name.localeCompare(b.name);
  const albumList = [...albums.values()].reverse();
  const artistList = [...artists.values()].sort(byName);
  return {
    allSongs: async () => songs,
    albums: async (
      offset = 0,
      _signal?: AbortSignal,
      order: AlbumOrder = 'newest',
    ) => {
      const list =
        order === 'newest'
          ? albumList
          : [...albumList].sort((a, b) =>
              order === 'alphabeticalByArtist'
                ? a.artist.localeCompare(b.artist) || byName(a, b)
                : byName(a, b),
            );
      return list.slice(offset, offset + PAGE_SIZE);
    },
    album: async (id: string) => available(albums.get(id)),
    artists: async () => artistList,
    artist: async (id: string) => available(artists.get(id)),
    playlists: async () => [...playlists.values()].sort(byName),
    playlist: async (id: string) => available(playlists.get(id)),
    search: async (query: string, offset = 0) => {
      const terms = normalize(query.trim()).split(/\s+/);
      const matches = (value: string) => {
        const text = normalize(value);
        return terms.every((term) => text.includes(term));
      };
      return {
        song: songs
          .filter((song) =>
            matches([song.title, song.artist, song.album].join(' ')),
          )
          .slice(offset, offset + PAGE_SIZE),
        album: offset
          ? []
          : albumList.filter((album) =>
              matches(album.name + ' ' + album.artist),
            ),
        artist: offset
          ? []
          : artistList.filter((artist) => matches(artist.name)),
      };
    },
  };
}
