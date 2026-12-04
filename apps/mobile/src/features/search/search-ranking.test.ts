import { describe, expect, it } from 'vitest';
import { rankSearchResults } from './search-ranking';

describe('search relevance', () => {
  it('lets an exact provider song outrank a partial library artist and album', () => {
    const artist = { title: 'The Tides', source: 'library' };
    const album = { title: 'Tides at Night', source: 'library' };
    const song = { title: 'Tides', source: 'provider' };
    expect(
      rankSearchResults('tides', [artist, album, song], (row) => row),
    ).toEqual([song, album, artist]);
  });

  it('scores an exact album title above songs with the query in their metadata', () => {
    const song = { title: 'Intro', album: 'Déjà Vu' };
    const album = { title: 'Déjà Vu' };
    expect(rankSearchResults('deja-vu', [song, album], (row) => row)).toEqual([
      album,
      song,
    ]);
  });

  it('matches track and artist together and preserves source order for ties', () => {
    const artist = { title: 'Cove' };
    const songs = [
      { title: 'Tides', artist: 'Cove', source: 'library' },
      { title: 'Tides', artist: 'Cove', source: 'provider' },
    ];
    expect(
      rankSearchResults('Cove Tides', [artist, ...songs], (row) => row),
    ).toEqual([...songs, artist]);
  });
});
