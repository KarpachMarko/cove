export const INITIAL_LOOKAHEAD = 4;
const HISTORY = 8;
const FULL_QUEUE_LIMIT = 100;

export function initialQueueWindow(index: number, count: number) {
  // Native previous/next and repeat only see the loaded window. Keep typical
  // albums intact even when resuming near the end of a disc.
  if (count <= FULL_QUEUE_LIMIT) return { start: 0, end: count };
  return {
    start: Math.max(0, index - HISTORY),
    end: Math.min(index + INITIAL_LOOKAHEAD, count),
  };
}
