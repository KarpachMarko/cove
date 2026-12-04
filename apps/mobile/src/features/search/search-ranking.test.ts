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
  it('interleaves equal global search scores without promoting weaker matches', () => {
    const track = { title: 'Tides' };
    const library = { ...track, source: 'library' };
    const first = { ...track, source: 'deezer', id: 1 };
    const second = { ...track, source: 'deezer', id: 2 };
    const weaker = { title: 'Tides Live', source: 'lossless' };
    const lossless = { ...track, source: 'lossless' };
    const hitmo = { ...track, source: 'hitmo' };
    expect(
      rankSearchResults(
        'Tides',
        [library, first, second, weaker, lossless, hitmo],
        (row) => row,
        {
          sourceFor: (row) => row.source,
        },
      ),
    ).toEqual([library, first, lossless, hitmo, second, weaker]);
  });

  it('ranks replacement recordings together and interleaves equally relevant sources', () => {
    const otherArtist = {
      title: 'Tides',
      artist: 'Other band',
      source: 'deezer',
    };
    const exact = { title: 'Tides', artist: 'Cove', album: 'Blue' };
    const first = { ...exact, source: 'deezer', id: 1 };
    const second = { ...exact, source: 'deezer', id: 2 };
    const alternateSource = { ...exact, source: 'lossless' };
    const partial = {
      title: 'The Tides Live',
      artist: 'Cove',
      album: 'Blue',
      source: 'lossless',
    };
    const originalAlbumMismatch = {
      title: 'Tides',
      artist: 'Cove',
      album: 'Live',
      source: 'lossless',
    };
    const rows = [
      otherArtist,
      first,
      second,
      partial,
      alternateSource,
      originalAlbumMismatch,
    ];
    expect(
      rankSearchResults('Tides', rows, (row) => row, {
        recording: exact,
        sourceFor: (row) => row.source,
      }),
    ).toEqual([
      first,
      alternateSource,
      second,
      originalAlbumMismatch,
      otherArtist,
      partial,
    ]);
  });
});
