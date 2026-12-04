import { describe, expect, it } from 'vitest';
import { queueDropTarget } from './queue-drop';
import { rowAtDragOffset } from '../../components/ui/sortable-list-layout';

describe('queue drop targets', () => {
  it('queues a copy of a played track immediately after the current track', () => {
    expect(queueDropTarget(1, 1, 3, 6)).toBeUndefined();
    expect(queueDropTarget(1, 2, 3, 6)).toBeUndefined();
    expect(queueDropTarget(2, 5, 3, 6)).toBeUndefined();
    expect(queueDropTarget(1, 5, 3, 6)).toEqual({ index: 3, line: 3 });
    expect(queueDropTarget(1, 2, 3, 3)).toBeUndefined();
  });

  it('keeps upcoming tracks and the drop line below history', () => {
    expect(queueDropTarget(3, 1, 3, 6)).toBeUndefined();
    expect(queueDropTarget(5, 1, 3, 6)).toEqual({ index: 3, line: 3 });
    expect(queueDropTarget(3, 5, 3, 6)).toEqual({ index: 5, line: 6 });
  });

  it('resolves targets beyond the mounted rows using scroll distance', () => {
    const from = 2_400;
    const over = rowAtDragOffset(from, 599 * 72 + 15, 72);
    expect(queueDropTarget(from, over, 3, 3_000)).toEqual({
      index: 2_999,
      line: 3_000,
    });
    expect(queueDropTarget(from, over + 20, 3, 3_000)).toEqual({
      index: 2_999,
      line: 3_000,
    });
    expect(rowAtDragOffset(from, 30, 72)).toBe(from);
  });
});
