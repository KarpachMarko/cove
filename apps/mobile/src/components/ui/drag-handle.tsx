import type { ComponentRef } from 'react';
import { View } from 'react-native';
import { GripVertical } from 'lucide-react-native';
import { colors } from '../../theme/tokens';

export function DragHandle({
  title,
  dragHandleRef,
  index,
  count,
  move,
  onPlayNext,
}: {
  title: string;
  dragHandleRef: (handle: ComponentRef<typeof View> | null) => void;
  index: number;
  count: number;
  move: (from: number, to: number) => void;
  onPlayNext?: () => void;
}) {
  if (!onPlayNext && count < 2) return null;
  return (
    <View
      ref={dragHandleRef}
      collapsable={false}
      accessible
      accessibilityRole={onPlayNext ? 'button' : 'adjustable'}
      accessibilityLabel={
        onPlayNext ? `Queue again: ${title}` : `Reorder ${title}`
      }
      accessibilityHint={
        onPlayNext
          ? 'Drag below the current track to play again'
          : 'Drag to reorder'
      }
      accessibilityValue={
        onPlayNext ? undefined : { min: 1, now: index + 1, max: count }
      }
      accessibilityActions={
        onPlayNext
          ? [{ name: 'activate', label: 'Play next' }]
          : [
              ...(index > 0
                ? [{ name: 'decrement', label: 'Move earlier' }]
                : []),
              ...(index < count - 1
                ? [{ name: 'increment', label: 'Move later' }]
                : []),
            ]
      }
      onAccessibilityAction={({ nativeEvent }) => {
        if (nativeEvent.actionName === 'activate') onPlayNext?.();
        if (nativeEvent.actionName === 'decrement' && index > 0)
          move(index, index - 1);
        if (nativeEvent.actionName === 'increment' && index < count - 1)
          move(index, index + 1);
      }}
      className="min-h-12 min-w-12 items-center justify-center rounded-xl"
    >
      <View pointerEvents="none">
        <GripVertical size={22} color={colors.muted} />
      </View>
    </View>
  );
}
