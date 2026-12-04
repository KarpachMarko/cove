import { useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  usePlaybackActions,
  usePlaybackQueue,
  usePlaybackSummary,
} from './playback-provider';

export function useTrackSwipe() {
  const { next, playEntry } = usePlaybackActions();
  const { entries, currentIndex } = usePlaybackQueue();
  const { repeat } = usePlaybackSummary();
  const previous =
    entries[currentIndex - 1] ??
    (currentIndex === 0 && repeat === 'all' && entries.length > 1
      ? entries.at(-1)
      : undefined);
  const canAdvance =
    currentIndex >= 0 &&
    (currentIndex < entries.length - 1 || repeat === 'all');
  const previousKey = previous?.key;
  const offset = useSharedValue(0);
  const pan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([-14, 14])
        .failOffsetY([-14, 14])
        .onUpdate(({ translationX }) => {
          if (
            (translationX > 0 && previousKey) ||
            (translationX < 0 && canAdvance)
          )
            offset.set(Math.max(-84, Math.min(84, translationX * 0.45)));
        })
        .onEnd(({ translationX, velocityX }, successful) => {
          if (!successful) return;
          const travel = translationX + velocityX * 0.12;
          if (travel < -44 && canAdvance) scheduleOnRN(next);
          if (travel > 44 && previousKey)
            scheduleOnRN(playEntry, previousKey, 'preserve');
        })
        .onFinalize(() => offset.set(withSpring(0))),
    [canAdvance, next, offset, playEntry, previousKey],
  );
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: offset.get() }],
  }));
  return { pan, style };
}
