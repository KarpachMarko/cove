import { describe, expect, it } from 'vitest';
import { nextRepeatMode, reorderForShuffle } from './queue-modes';

const song = {
  id: 'song',
  title: 'Tides',
  artist: 'Cove',
  album: 'Blue',
  duration: 85,
};
const entries = ['played', 'current', 'a', 'b', 'c', 'tail'].map((key) => ({
  key,
  song,
}));
const keys = (value: typeof entries) => value.map(({ key }) => key);

describe('queue modes', () => {
  it('shuffles upcoming duplicate occurrences without moving history, the current track, or unfilled tails', () => {
    expect(keys(reorderForShuffle(entries, 1, undefined, 1, () => 0))).toEqual([
      'played',
      'current',
      'b',
      'c',
      'a',
      'tail',
    ]);
  });

  it('restores the original order of unplayed entries after the active track advances', () => {
    const shuffled = reorderForShuffle(entries, 1, undefined, 1, () => 0);
    expect(keys(reorderForShuffle(shuffled, 2, keys(entries), 1))).toEqual([
      'played',
      'current',
      'b',
      'a',
      'c',
      'tail',
    ]);
  });

  it('cycles repeat all, repeat one, and off', () => {
    expect(nextRepeatMode('none')).toBe('all');
    expect(nextRepeatMode('all')).toBe('single');
    expect(nextRepeatMode('single')).toBe('none');
  });
});
