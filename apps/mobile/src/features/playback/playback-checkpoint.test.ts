import { describe, expect, it } from 'vitest';
import { initialQueueWindow } from './queue-window';
import {
  readPlaybackCheckpoint,
  playbackCheckpointSchema,
} from './playback-checkpoint';

const song = { id: 'song', title: 'Tides' };
const checkpoint = {
  version: 1,
  providerKey: 'disconnected',
  songs: [song, song],
  index: 1,
  seconds: 48.5,
};

describe('playback checkpoints', () => {
  it('restores the selected occurrence and time even when a song appears twice', () => {
    const restored = playbackCheckpointSchema.parse(checkpoint);
    expect(restored.songs).toHaveLength(2);
    expect(restored.index).toBe(1);
    expect(restored.seconds).toBe(48.5);
  });

  it('rejects invalid snapshots and discards fields outside the saved contract', () => {
    expect(
      playbackCheckpointSchema.safeParse({ ...checkpoint, index: 2 }).success,
    ).toBe(false);
    expect(
      playbackCheckpointSchema.safeParse({ ...checkpoint, seconds: -1 })
        .success,
    ).toBe(false);
    const parsed = playbackCheckpointSchema.parse({
      ...checkpoint,
      apiKey: 'secret',
      songs: [{ ...song, uri: 'signed-url' }, song],
    });
    expect(parsed).not.toHaveProperty('apiKey');
    expect(parsed.songs[0]).not.toHaveProperty('uri');
  });
  it('keeps repeat and the original shuffle order in a saved queue', () => {
    const restored = playbackCheckpointSchema.parse({
      ...checkpoint,
      repeat: 'all',
      originalOrder: [1, 0],
    });
    expect(restored.repeat).toBe('all');
    expect(restored.originalOrder).toEqual([1, 0]);
    expect(
      playbackCheckpointSchema.safeParse({
        ...checkpoint,
        originalOrder: [0, 0],
      }).success,
    ).toBe(false);
  });

  it('restores a Hitmo recording without replacing its provider identity', () => {
    const track = {
      target: 'hitmo:track:12',
      provider: 'hitmo',
      title: 'Tides',
      artist: 'Cove',
      album: '',
      duration: 180,
    };
    const restored = playbackCheckpointSchema.parse({
      ...checkpoint,
      songs: [
        song,
        { ...song, providerPlayback: { track, sessionId: 'old-session' } },
      ],
    });
    expect(restored.songs[restored.index]?.providerPlayback?.track).toEqual(
      track,
    );
  });
});

describe('restarting during a provider album', () => {
  const file = (contents: string) => ({
    exists: true,
    text: async () => contents,
  });
  const providerSong = (id: number) => {
    const target = `deezer:track:${id}`;
    return {
      id: target,
      title: 'Tides',
      providerPlayback: {
        sessionId: `session-${id}`,
        track: {
          target,
          provider: 'deezer',
          title: 'Tides',
          artist: 'Cove',
          album: 'Blue',
          albumTarget: 'deezer:album:42',
          duration: 180,
        },
      },
    };
  };
  const songs = [
    ...Array.from({ length: 12 }, (_, i) => providerSong(i)),
    song,
    providerSong(0),
    providerSong(13),
  ];
  const album = { ...checkpoint, providerKey: 'server', songs, index: 13 };

  it('uses the completed pending queue over a shorter old save and loads the entire album into the player', async () => {
    const restored = await readPlaybackCheckpoint(
      file(JSON.stringify(checkpoint)),
      file(JSON.stringify(album)),
    );
    expect(restored).toMatchObject(album);
    const { start, end } = initialQueueWindow(
      restored!.index,
      restored!.songs.length,
    );
    const loaded = restored!.songs.slice(start, end);
    expect(loaded.map((item) => item.id)).toEqual(songs.map((item) => item.id));
    expect(restored!.index - start).toBe(13);
    expect(loaded[13]?.providerPlayback?.track.albumTarget).toBe(
      'deezer:album:42',
    );
  });

  it.each(['{"songs":[', '{"songs":[]}'])(
    'falls back to the full saved album when the pending file is incomplete (%s)',
    async (pending) => {
      expect(
        await readPlaybackCheckpoint(
          file(JSON.stringify(album)),
          file(pending),
        ),
      ).toMatchObject(album);
    },
  );

  it('still batches large queues around the selected track', () => {
    expect(initialQueueWindow(2000, 5000)).toEqual({ start: 1992, end: 2004 });
  });
});
