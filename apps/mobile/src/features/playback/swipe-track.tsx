import {
  Animated,
  PanResponder,
  View,
  type PressableProps,
} from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { Check, ListEnd, ListStart, Trash2 } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { QueueSong } from '@cove/core';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { usePlaybackActions } from './playback-provider';

const actionWidth = 88;
const swipeWidth = actionWidth * 2;

export function SwipeTrack({
  getSong,
  onRemove,
  onPress,
  label,
  showActions,
  children,
}: {
  onRemove?: () => void;
  getSong?: () => QueueSong;
  onPress: () => void;
  label: string;
  showActions: () => void;
  children: (body: PressableProps, menu: () => void) => React.ReactNode;
}) {
  const [offset] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [last, setLast] = useState(false);
  const committing = useRef(false);
  const revealWidth = onRemove ? actionWidth : swipeWidth;
  const threshold = Math.max(revealWidth + 32, width * (onRemove ? 0.5 : 0.64));
  const progress = offset.interpolate({
    inputRange: [revealWidth, threshold],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const { enqueue } = usePlaybackActions();
  const queue = useCallback(
    (position: 'next' | 'last') => {
      if (getSong) enqueue(getSong(), position);
    },
    [enqueue, getSong],
  );
  const settle = useCallback(
    (reveal: boolean) => {
      setOpen(reveal);

      Animated.spring(offset, {
        toValue: reveal ? revealWidth : 0,
        speed: 24,
        bounciness: 0,
        useNativeDriver: true,
      }).start();
    },
    [offset, revealWidth],
  );
  const commit = useCallback(
    (position: 'next' | 'last' = 'next') => {
      if (committing.current) return;
      committing.current = true;
      setLast(position === 'last');
      setOpen(false);
      Animated.timing(offset, {
        toValue: width,
        duration: 150,
        useNativeDriver: true,
      }).start(() => {
        if (!onRemove) queue(position);
        setConfirmed(true);
        setTimeout(() => {
          onRemove?.();
          committing.current = false;
          setConfirmed(false);
          setLast(false);
          settle(false);
        }, 320);
      });
    },
    [offset, onRemove, queue, settle, width],
  );
  const swipe = useMemo(() => {
    const start = open ? revealWidth : 0;
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        !committing.current &&
        (open ? Math.abs(dx) : dx) > 16 &&
        Math.abs(dx) > Math.abs(dy) * 1.5,
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, { dx }) => {
        const distance = Math.max(0, start + dx);
        offset.setValue(Math.min(width, distance));
      },
      onPanResponderRelease: (_, { dx }) => {
        if (start + dx >= threshold) {
          commit();
        } else {
          settle(open ? dx > -42 : dx > 48);
        }
      },
      onPanResponderTerminate: () => settle(open),
    });
  }, [commit, offset, open, revealWidth, settle, threshold, width]);
  const close = () => settle(false);
  const body: PressableProps = {
    onPress: open ? close : onPress,
    onLongPress: showActions,
    accessibilityRole: 'button',
    accessibilityLabel: label,
    accessibilityActions: [
      { name: 'longpress', label: 'Song actions' },
      ...(onRemove ? [{ name: 'remove', label: 'Remove from queue' }] : []),
      ...(getSong
        ? [
            { name: 'next', label: 'Play next' },
            { name: 'last', label: 'Add to queue' },
          ]
        : []),
    ],
    onAccessibilityAction: ({ nativeEvent: { actionName } }) => {
      if (actionName === 'remove') commit();
      if (actionName === 'longpress') showActions();
      if (actionName === 'next' || actionName === 'last') {
        queue(actionName);
        close();
      }
    },
  };
  return (
    <View
      className={
        getSong ? 'overflow-hidden border-b border-line' : 'overflow-hidden'
      }
      onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
      {...((getSong || onRemove) && swipe.panHandlers)}
    >
      {(getSong || onRemove) && (
        <View
          className="absolute inset-0 bg-primary"
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
          pointerEvents={open ? 'auto' : 'none'}
        >
          <Animated.View
            className="absolute inset-0 flex-row"
            style={{
              opacity: Animated.subtract(1, progress),
              transform: [{ translateX: Animated.multiply(progress, 28) }],
            }}
          >
            {onRemove ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Remove from queue"
                onPress={() => commit()}
                style={{ width: actionWidth }}
                className="items-center justify-center gap-1"
              >
                <Trash2 size={23} color="#ffffff" />
                <Text className="text-sm font-semibold text-white">Remove</Text>
              </Pressable>
            ) : (
              (
                [
                  { action: 'next', label: 'Play next', icon: ListStart },
                  { action: 'last', label: 'Add to queue', icon: ListEnd },
                ] as const
              ).map(({ action, label, icon: Icon }) => (
                <Pressable
                  key={action}
                  accessibilityRole="button"
                  onPress={() => commit(action)}
                  style={{ width: actionWidth }}
                  className={`items-center justify-center gap-1 ${action === 'next' ? 'bg-primary' : 'bg-blush'}`}
                >
                  <Icon
                    size={23}
                    color={action === 'next' ? '#ffffff' : colors.primary}
                  />
                  <Text
                    className={
                      action === 'next'
                        ? 'text-sm font-semibold text-white'
                        : 'text-sm font-semibold text-primary'
                    }
                  >
                    {label}
                  </Text>
                </Pressable>
              ))
            )}
          </Animated.View>
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            className="absolute inset-0 flex-row items-center gap-2 px-5"
            style={{
              opacity: progress,
              transform: [
                {
                  translateX: progress.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-24, 0],
                  }),
                },
              ],
            }}
          >
            {confirmed ? (
              <Check size={23} color="#ffffff" />
            ) : onRemove ? (
              <Trash2 size={23} color="#ffffff" />
            ) : last ? (
              <ListEnd size={23} color="#ffffff" />
            ) : (
              <ListStart size={23} color="#ffffff" />
            )}
            <Text className="font-semibold text-white">
              {last
                ? confirmed
                  ? 'Added to queue'
                  : 'Add to queue'
                : onRemove
                  ? confirmed
                    ? 'Removed from queue'
                    : 'Remove from queue'
                  : confirmed
                    ? 'Playing next'
                    : 'Play next'}
            </Text>
          </Animated.View>
        </View>
      )}
      <Animated.View
        style={{ transform: [{ translateX: offset }] }}
        className="bg-background"
      >
        {children(body, open ? close : showActions)}
      </Animated.View>
    </View>
  );
}
