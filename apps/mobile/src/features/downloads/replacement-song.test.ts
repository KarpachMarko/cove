import { ServiceError, type Song } from '@cove/core';
import { expect, it, vi } from 'vitest';
import { indexedReplacement } from './replacement-song';

const original: Song = {
  id: 'old',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  albumId: 'album',
  duration: 100,
  track: 1,
  discNumber: 1,
  path: 'Artist/Album/Title.mp3',
};
const updated = { ...original, id: 'new', path: 'Artist/Album/Title.flac' };

function client(songs: Song[]) {
  return {
    song: vi.fn().mockRejectedValue(new ServiceError('Missing', 404)),
    album: vi.fn().mockResolvedValue({ song: songs }),
    search: vi.fn().mockResolvedValue({ song: [] }),
  };
}
const signal = new AbortController().signal;

it('uses the updated metadata for an unchanged ID', async () => {
  const library = client([]);
  const sameId = { ...original, duration: 110 };
  library.song.mockResolvedValue(sameId);
  await expect(indexedReplacement(library, original, signal)).resolves.toEqual(
    sameId,
  );
  expect(library.album).not.toHaveBeenCalled();
});

it('follows a changed ID by matching the file path without its extension', async () => {
  const library = client([
    { ...original, id: 'other', path: 'Artist/Album/Other.flac' },
    updated,
  ]);
  await expect(indexedReplacement(library, original, signal)).resolves.toEqual(
    updated,
  );
});

it('does not guess between indistinguishable tracks on a server that omits paths', async () => {
  const song = { ...original, path: undefined };
  const library = client([
    { ...song, id: 'one' },
    { ...song, id: 'two' },
  ]);
  await expect(
    indexedReplacement(library, song, signal),
  ).resolves.toBeUndefined();
});

it('finds a replacement with downloaded title and album tags using its file path', async () => {
  const library = client([]);
  const renamed = {
    ...updated,
    title: 'New title',
    album: 'Another album',
    artist: 'New artist',
  };
  library.search.mockResolvedValue({
    song: [{ ...renamed, path: 'Other/Title.flac' }, renamed],
  });
  await expect(
    indexedReplacement(library, original, signal, renamed.title),
  ).resolves.toEqual(renamed);
  expect(library.search).toHaveBeenCalledWith(renamed.title, 0, signal);
});
