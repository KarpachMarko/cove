import {
  Animated,
  PanResponder,
  View,
  type PressableProps,
} from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { ListEnd, ListStart } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { QueueSong } from '@cove/core';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { usePlaybackActions } from './playback-provider';

const actionWidth = 88;
const swipeWidth = actionWidth * 2;

export function SwipeTrack({
  getSong,
  onPress,
  label,
  showActions,
  children,
}: {
  getSong?: () => QueueSong;
  onPress: () => void;
  label: string;
  showActions: () => void;
  children: (body: PressableProps, menu: () => void) => React.ReactNode;
}) {
  const [offset] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const armThreshold = useRef(false);
  const rowWidth = useRef(0);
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
      armThreshold.current = false;
      setArmed(false);
      Animated.spring(offset, {
        toValue: reveal ? swipeWidth : 0,
        speed: 24,
        bounciness: 0,
        useNativeDriver: true,
      }).start();
    },
    [offset],
  );
  const swipe = useMemo(() => {
    const start = open ? swipeWidth : 0;
    const threshold = () => Math.max(swipeWidth + 32, rowWidth.current * 0.64);
    return PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) =>
        (open ? Math.abs(dx) : dx) > 16 && Math.abs(dx) > Math.abs(dy) * 1.5,
      onPanResponderGrant: () => offset.stopAnimation(),
      onPanResponderMove: (_, { dx }) => {
        const distance = Math.max(0, start + dx);
        offset.setValue(Math.min(rowWidth.current || swipeWidth, distance));
        const shouldArm = distance >= threshold();
        if (armThreshold.current !== shouldArm) {
          armThreshold.current = shouldArm;
          setArmed(shouldArm);
        }
      },
      onPanResponderRelease: (_, { dx }) => {
        if (start + dx >= threshold()) {
          queue('next');
          settle(false);
        } else {
          settle(open ? dx > -42 : dx > 48);
        }
      },
      onPanResponderTerminate: () => settle(open),
    });
  }, [queue, offset, open, settle]);
  const close = () => settle(false);
  const body: PressableProps = {
    onPress: open ? close : onPress,
    onLongPress: showActions,
    accessibilityRole: 'button',
    accessibilityLabel: label,
    accessibilityActions: [
      { name: 'longpress', label: 'Song actions' },
      ...(getSong
        ? [
            { name: 'next', label: 'Play next' },
            { name: 'last', label: 'Add to queue' },
          ]
        : []),
    ],
    onAccessibilityAction: ({ nativeEvent: { actionName } }) => {
      if (actionName === 'longpress') showActions();
      if (actionName === 'next' || actionName === 'last') {
        queue(actionName);
        close();
      }
    },
  };
  return (
    <View
      className="overflow-hidden border-b border-line"
      onLayout={({ nativeEvent }) => {
        rowWidth.current = nativeEvent.layout.width;
      }}
      {...(getSong && swipe.panHandlers)}
    >
      {getSong && (
        <View
          className="absolute inset-0 flex-row bg-blush"
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        >
          {armed ? (
            <View
              className="flex-1 flex-row items-center gap-2 bg-primary px-5"
              accessible={false}
            >
              <ListStart size={23} color="#ffffff" />
              <Text className="font-semibold text-white">
                Release to play next
              </Text>
            </View>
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
                onPress={() => {
                  queue(action);
                  settle(false);
                }}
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
