import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  Modal,
  Platform,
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
  visible,
}: {
  children: (close: (afterClose?: () => void) => void) => ReactNode;
  onClose: () => void;
  label: string;
  visible: boolean;
}) {
  const { height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const closing = useRef(false);
  const [position] = useState(() => new Animated.Value(0));
  const [opacity] = useState(() => new Animated.Value(0));
  const inline = Platform.OS === 'android';
  const [sheetHeight, setSheetHeight] = useState<number>();
  const sheetStyle = useMemo(
    () => ({
      transform: [
        {
          translateY: position.interpolate({
            inputRange: [0, 1],
            outputRange: [sheetHeight ?? height, 0],
          }),
        },
      ],
    }),
    [height, position, sheetHeight],
  );

  const open = useCallback(() => {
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
  }, [opacity, position, reducedMotion]);

  const close = useCallback(
    (afterClose?: () => void) => {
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
    },
    [onClose, opacity, position, reducedMotion],
  );

  useLayoutEffect(() => {
    if (!visible) return;
    closing.current = false;
    const back = inline
      ? BackHandler.addEventListener('hardwareBackPress', () => {
          close();
          return true;
        })
      : undefined;
    if (inline) open();
    return () => {
      back?.remove();
      position.stopAnimation();
      opacity.stopAnimation();
      position.setValue(0);
      opacity.setValue(0);
    };
  }, [close, inline, open, opacity, position, visible]);

  const content = (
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
        className="max-h-[95%]"
        style={sheetStyle}
        onLayout={
          inline
            ? ({ nativeEvent }) => setSheetHeight(nativeEvent.layout.height)
            : undefined
        }
      >
        <SafeAreaView
          accessibilityViewIsModal
          edges={['bottom', 'left', 'right']}
          className="shrink gap-3 rounded-t-3xl border-t border-line bg-background px-5 pb-3 pt-4"
        >
          <View className="h-1 w-9 self-center rounded-full bg-line" />
          {children(close)}
        </SafeAreaView>
      </Animated.View>
    </View>
  );

  // Keep the Android sheet in the existing window so its controls can be ready before a tap.
  return inline ? (
    <View
      className="absolute inset-0 overflow-hidden"
      pointerEvents={visible ? 'auto' : 'none'}
      importantForAccessibility={visible ? 'yes' : 'no-hide-descendants'}
    >
      {content}
    </View>
  ) : (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onShow={open}
      onRequestClose={() => close()}
    >
      {content}
    </Modal>
  );
}
