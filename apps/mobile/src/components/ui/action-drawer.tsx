import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';

export function ActionDrawer({
  children,
  onClose,
  label,
}: {
  children: (close: (afterClose?: () => void) => void) => ReactNode;
  onClose: () => void;
  label: string;
}) {
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const closing = useRef(false);
  const position = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(
    () => () => {
      position.stopAnimation();
      opacity.stopAnimation();
    },
    [opacity, position],
  );
  function open() {
    if (closing.current) return;
    Animated.parallel([
      Animated.timing(position, {
        toValue: 1,
        duration: reducedMotion ? 0 : 225,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: reducedMotion ? 0 : 125,
        useNativeDriver: true,
      }),
    ]).start();
  }

  function close(afterClose?: () => void) {
    if (closing.current) return;
    closing.current = true;
    Animated.parallel([
      Animated.timing(position, {
        toValue: 0,
        duration: reducedMotion ? 0 : 175,
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: reducedMotion ? 0 : 125,
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onClose();
        afterClose?.();
      }
    });
  }

  return (
    <Modal
      transparent
      animationType="none"
      onShow={open}
      onRequestClose={() => close()}
    >
      <View className="flex-1 justify-end">
        <Animated.View
          className="absolute inset-0 bg-black/40"
          style={{ opacity }}
        >
          <Pressable
            className="flex-1"
            accessibilityRole="button"
            accessibilityLabel={`Dismiss ${label}`}
            onPress={() => close()}
          />
        </Animated.View>
        <Animated.View
          style={{
            transform: [
              {
                translateY: position.interpolate({
                  inputRange: [0, 1],
                  outputRange: [height, 0],
                }),
              },
            ],
          }}
        >
          <SafeAreaView
            accessibilityViewIsModal
            edges={['bottom', 'left', 'right']}
            className="gap-3 rounded-t-3xl border-t border-line bg-background px-5 pb-3 pt-4"
          >
            <View className="h-1 w-9 self-center rounded-full bg-line" />
            {children(close)}
          </SafeAreaView>
        </Animated.View>
      </View>
    </Modal>
  );
}
