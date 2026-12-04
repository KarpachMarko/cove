import { shuffled, type QueueEntry } from '@cove/core';
import { z } from 'zod';

export const repeatModeSchema = z.enum(['none', 'all', 'single']);
export type RepeatMode = z.infer<typeof repeatModeSchema>;

export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  return mode === 'none' ? 'all' : mode === 'all' ? 'single' : 'none';
}

export function reorderForShuffle(
  entries: readonly QueueEntry[],
  currentIndex: number,
  baseline: readonly string[] | undefined,
  tailCount: number,
  random = Math.random,
): QueueEntry[] {
  const start = currentIndex + 1;
  const end = Math.max(start, entries.length - tailCount);
  const upcoming = entries.slice(start, end);
  if (!baseline) {
    return [
      ...entries.slice(0, start),
      ...shuffled(upcoming, random),
      ...entries.slice(end),
    ];
  }

  const remaining = new Map(upcoming.map((entry) => [entry.key, entry]));
  const restored = baseline.flatMap((key) => {
    const entry = remaining.get(key);
    remaining.delete(key);
    return entry ? [entry] : [];
  });
  return [
    ...entries.slice(0, start),
    ...restored,
    ...remaining.values(),
    ...entries.slice(end),
  ];
}
