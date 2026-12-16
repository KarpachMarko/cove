import { describe, expect, it } from 'vitest';
import { PAGE_SIZE, type Song } from '@cove/core';
import { offlineCatalog } from './offline-catalog';

const track: Song = {
  id: 'one',
  artist: 'Björk',
  artistId: 'artist',
  album: 'Post',
  albumId: 'album',
  title: 'Army of Me',
  duration: 234,
  track: 1,
};
const second = { ...track, id: 'two', title: 'Hyperballad', discNumber: 2 };
describe('downloaded library', () => {
  it('orders a partial album and preserves playlist occurrences while excluding missing files', async () => {
    const catalog = offlineCatalog(
      [second, track],
      [{ id: 'p', name: 'Mix', ids: ['two', 'absent', 'one', 'two'] }],
    );
    expect((await catalog.album('album')).song).toEqual([track, second]);
    expect(await catalog.artist('artist')).toMatchObject({
      albumCount: 1,
      album: [{ id: 'album', songCount: 2 }],
    });
    expect(await catalog.playlist('p')).toMatchObject({
      readonly: true,
      songCount: 3,
      entry: [second, track, second],
    });
    expect(await catalog.allSongs()).toEqual([second, track]);
  });
  it('searches local metadata without case or accent sensitivity', async () => {
    const catalog = offlineCatalog([track, second], []);
    expect((await catalog.search('bjork ARMY')).song).toEqual([track]);
    expect((await catalog.search('post')).album).toMatchObject([
      { id: 'album' },
    ]);
    expect((await catalog.search('BJORK')).artist).toMatchObject([
      { id: 'artist' },
    ]);
  });
  it('paginates missing-ID albums without combining different artists', async () => {
    const songs = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => ({
      ...track,
      id: String(i),
      artist: String(i),
      albumId: undefined,
      artistId: undefined,
    }));
    const catalog = offlineCatalog(songs, []);
    const next = await catalog.albums(PAGE_SIZE);
    expect(next).toHaveLength(1);
    expect((await catalog.album(next[0]!.id)).song).toEqual([songs[0]]);
    expect((await catalog.search('post', PAGE_SIZE)).song).toEqual(
      songs.slice(PAGE_SIZE),
    );
  });
  it('handles an empty account and unavailable routes', async () => {
    const catalog = offlineCatalog(
      [],
      [{ id: 'p', name: 'Mix', ids: ['missing'] }],
    );
    expect(await catalog.playlists()).toEqual([]);
    expect(await catalog.search('song')).toEqual({
      album: [],
      artist: [],
      song: [],
    });
    await expect(catalog.album('missing')).rejects.toThrow('Reconnect');
  });
});
