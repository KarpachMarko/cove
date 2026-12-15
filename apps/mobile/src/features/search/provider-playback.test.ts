import { describe, expect, it } from 'vitest';
import {
  insertQueue,
  ZenSyncClient,
  type ProviderTrack,
  type QueueSong,
} from '@cove/core';
import {
  albumRows,
  playable,
  providerQueue,
  recordingSong,
} from './provider-playback';

const album = {
  title: 'Blue',
  artist: 'Cove',
  provider: 'deezer',
  target: 'deezer:album:42',
} as const;
const track: ProviderTrack = {
  ...album,
  target: 'deezer:track:1',
  title: 'Tides',
  album: 'Blue',
  duration: 180,
};
const match = {
  id: 'library',
  title: 'Tides',
  artist: 'Cove',
  album: 'Blue',
  duration: 180,
};
function stream(track: ProviderTrack): QueueSong {
  return {
    ...match,
    id: track.target,
    providerPlayback: { track, sessionId: 'session' },
  };
}

describe('provider playback', () => {
  it('orders discs and positions, skips unavailable songs, and advances from the selected occurrence', async () => {
    const raw = {
      title: 'Tides',
      duration: 180,
      album: { title: 'Blue' },
      artist: { name: 'Cove' },
    };
    const api = new ZenSyncClient(
      { url: 'https://example.com', apiKey: 'test' },
      async () =>
        Response.json({
          tracks: [
            {
              ...raw,
              id: 3,
              title: 'Finale',
              disk_number: 2,
              track_position: 1,
            },
            { ...raw, id: 1, readable: false, discNumber: 1, trackNumber: 3 },
            {
              ...raw,
              id: 2,
              title: 'Missing',
              readable: false,
              track_position: 2,
            },
            { ...raw, id: 4, title: 'Opening', track_position: 1 },
            {
              ...raw,
              id: 4,
              title: 'Opening',
              disk_number: 2,
              track_position: 2,
            },
          ],
        }),
    );
    const catalog = await api.search(album.target, 'deezer');
    const rows = albumRows(album, catalog.tracks, [match]);
    expect(rows.map(playable)).toEqual([true, false, true, true, true]);
    const queue = providerQueue(rows, stream, 2);
    expect(queue.songs.map((song) => song.id)).toEqual([
      'deezer:track:4',
      'library',
      'deezer:track:3',
      'deezer:track:4',
    ]);
    expect(queue.songs[queue.start]).toBe(match);
    expect(queue.songs[queue.start + 1]?.providerPlayback?.track.title).toBe(
      'Finale',
    );
    expect(providerQueue(rows, stream, 4).start).toBe(3);
    expect(providerQueue(rows, stream).start).toBe(0);
  });
  it('keeps catalog order without positions and resolves just one song for search', () => {
    const other = { ...track, target: 'deezer:track:2' };
    expect(
      albumRows(album, [other, track], []).map((row) => row.track.target),
    ).toEqual([other.target, track.target]);
    expect(recordingSong({ track }, stream).providerPlayback?.track).toBe(
      track,
    );
    expect(recordingSong({ track, match }, stream)).toBe(match);
    expect(playable({ track: { ...track, readable: false } })).toBe(false);
  });
  it.each(['next', 'last'] as const)(
    'inserts a single matched or provider song at %s',
    (position) => {
      const current = {
        entries: ['a', 'b', 'c'].map((key) => ({ key, song: match })),
        currentIndex: 1,
      };
      for (const local of [undefined, match]) {
        const song = recordingSong({ track, match: local }, stream);
        const queue = insertQueue(current, { key: 'added', song }, position);
        expect(queue.currentIndex).toBe(1);
        expect(queue.entries[position === 'next' ? 2 : 3]?.song.id).toBe(
          local?.id ?? track.target,
        );
        expect(queue.entries).toHaveLength(4);
      }
    },
  );
});
