import { mediaArtist } from '../search/track-credits';
import { PAGE_SIZE } from '@cove/core';
import type { NavidromeClient, QueueEntry, Song } from '@cove/core';
import type { QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import type { CarMediaItem } from '../../platform/car-media.types';

const folderKinds = z.enum([
  'queue',
  'playlists',
  'playlist',
  'library',
  'songs',
  'albums',
  'album',
  'artists',
  'artist',
]);
const offsetSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const folderId = z.tuple([folderKinds, z.string(), offsetSchema]);
const trackFolder = z.tuple([
  z.enum(['songs', 'album', 'playlist']),
  z.string(),
  offsetSchema,
]);
const selectionId = z.union([
  z.tuple([z.literal('entry'), z.string()]),
  z.tuple([z.literal('track'), trackFolder, offsetSchema, z.string()]),
]);
type FolderId = z.infer<typeof folderId>;
type TrackFolder = z.infer<typeof trackFolder>;
type SelectionId = z.infer<typeof selectionId>;

// Now Playing and the Queue folder must identify the same occurrence of a song.
export function queueMediaId(key: string) {
  return JSON.stringify(['entry', key]);
}

function parse(id: string): unknown {
  try {
    return JSON.parse(id);
  } catch {
    return undefined;
  }
}

function folder(
  kind: FolderId[0],
  title: string,
  id = '',
  offset = 0,
  artist?: string,
): CarMediaItem {
  return {
    id: JSON.stringify([kind, id, offset]),
    title,
    artist,
    browsable: true,
  };
}

function track(
  id: SelectionId,
  song: Pick<Song, 'title' | 'artist' | 'album'>,
  artist = song.artist,
): CarMediaItem {
  return {
    id: id[0] === 'entry' ? queueMediaId(id[1]) : JSON.stringify(id),
    title: song.title,
    artist,
    album: song.album,
    browsable: false,
  };
}

function pageItems(
  items: CarMediaItem[],
  [kind, id, offset]: FolderId,
  hasMore: boolean,
) {
  return hasMore
    ? [...items, folder(kind, 'Next page', id, offset + PAGE_SIZE)]
    : items;
}

export function createCarCatalog(
  cache: QueryClient,
  library: NavidromeClient,
  providerKey: string,
) {
  function fetch<T>(
    key: readonly unknown[],
    query: (signal: AbortSignal) => Promise<T>,
  ) {
    return cache.fetchQuery({
      queryKey: key,
      queryFn: ({ signal }) => query(signal),
      networkMode: 'always',
      retry: false,
    });
  }

  function tracks([kind, id, offset]: TrackFolder) {
    switch (kind) {
      case 'songs':
        return fetch(['library', 'car-songs', offset], (signal) =>
          library.songs(offset, signal),
        );
      case 'album':
        return fetch(['library', 'album', id], (signal) =>
          library.album(id, signal),
        ).then(({ song }) => song);
      case 'playlist':
        return fetch(['library', 'playlist', id], (signal) =>
          library.playlist(id, signal),
        ).then(({ entry }) => entry);
    }
  }

  return {
    async children(
      parentId: string,
      queue: readonly QueueEntry[],
    ): Promise<CarMediaItem[]> {
      const parent = folderId.parse(
        parentId === 'queue' ? ['queue', '', 0] : parse(parentId),
      );
      const [kind, id, offset] = parent;
      const end = offset + PAGE_SIZE;
      switch (kind) {
        case 'queue': {
          const items = queue
            .slice(offset, end)
            .map(({ key, song }) =>
              track(
                ['entry', key],
                song,
                mediaArtist(cache, providerKey, song),
              ),
            );
          return pageItems(items, parent, queue.length > end);
        }
        case 'library':
          return [
            folder('albums', 'Albums'),
            folder('artists', 'Artists'),
            folder('songs', 'Songs'),
          ];
        case 'playlists': {
          const playlists = await fetch(['library', 'playlists'], (signal) =>
            library.playlists(signal),
          );
          const items = playlists
            .slice(offset, end)
            .map(({ id, name }) => folder('playlist', name, id));
          return pageItems(items, parent, playlists.length > end);
        }
        case 'artists': {
          const artists = await fetch(['library', 'artists'], (signal) =>
            library.artists(signal),
          );
          const items = artists
            .slice(offset, end)
            .map(({ id, name }) => folder('artist', name, id));
          return pageItems(items, parent, artists.length > end);
        }
        case 'albums': {
          const albums = await fetch(
            ['library', 'car-albums', offset],
            (signal) => library.albums(offset, signal),
          );
          const items = albums.map(({ id, name, artist }) =>
            folder('album', name, id, 0, artist),
          );
          return pageItems(items, parent, albums.length === PAGE_SIZE);
        }
        case 'artist': {
          const artist = await fetch(['library', 'artist', id], (signal) =>
            library.artist(id, signal),
          );
          const items = artist.album
            .slice(offset, end)
            .map(({ id, name, artist }) =>
              folder('album', name, id, 0, artist),
            );
          return pageItems(items, parent, artist.album.length > end);
        }
        case 'songs':
        case 'playlist':
        case 'album': {
          const collection: TrackFolder = [
            kind,
            id,
            kind === 'songs' ? offset : 0,
          ];
          const songs = await tracks(collection);
          const firstIndex = kind === 'songs' ? 0 : offset;
          const items = songs
            .slice(firstIndex, firstIndex + PAGE_SIZE)
            .map((song, index) =>
              track(['track', collection, firstIndex + index, song.id], song),
            );
          const hasMore =
            kind === 'songs' ? songs.length === PAGE_SIZE : songs.length > end;
          return pageItems(items, parent, hasMore);
        }
      }
    },
    selection(mediaId: string) {
      const selection = selectionId.safeParse(parse(mediaId));
      if (!selection.success) return;
      if (selection.data[0] === 'entry') return { queueKey: selection.data[1] };

      const [, collection, index, id] = selection.data;
      return {
        index,
        async seed(signal: AbortSignal) {
          const songs = await tracks(collection);
          // A playlist edit between browsing and selection must never play a different track.
          return !signal.aborted && songs[index]?.id === id ? songs : [];
        },
      };
    },
  };
}
