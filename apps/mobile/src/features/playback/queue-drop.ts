import { rowDropPosition } from '../../components/ui/sortable-list-layout';
import type { DropTarget } from '../../components/ui/sortable-list-layout';

export function queueDropTarget(
  from: number,
  over: number,
  upcomingStart: number,
  rowCount: number,
): DropTarget | undefined {
  if (from === upcomingStart - 1) return;
  if (from < upcomingStart) {
    return over >= upcomingStart
      ? { index: upcomingStart, line: upcomingStart }
      : undefined;
  }

  const to = Math.max(upcomingStart, Math.min(rowCount - 1, over));
  if (from !== to) return { index: to, line: rowDropPosition(from, to) };
}
