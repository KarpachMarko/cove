export type DropTarget = { index: number; line: number };

export function rowAtDragOffset(
  index: number,
  offset: number,
  rowHeight: number,
) {
  return index + Math.round(offset / rowHeight);
}

export function rowDropPosition(from: number, to: number) {
  return to > from ? to + 1 : to;
}
