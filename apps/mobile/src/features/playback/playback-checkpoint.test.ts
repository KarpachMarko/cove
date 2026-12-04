import { describe, expect, it } from 'vitest';
import { playbackCheckpointSchema } from './playback-checkpoint';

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
