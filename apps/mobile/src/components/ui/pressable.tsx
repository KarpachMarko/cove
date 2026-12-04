import { useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable as NativePressable,
  View,
} from 'react-native';
import type { PressableProps } from 'react-native';

export function Pressable({
  children,
  className = '',
  onPressIn,
  onPressOut,
  ...props
}: PressableProps) {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  const nativeRipple = Platform.OS === 'android';
  return (
    <NativePressable
      {...props}
      className={`overflow-hidden ${className}`}
      android_ripple={{ color: '#80808029', foreground: true }}
      onPressIn={(event) => {
        if (!nativeRipple) {
          const { locationX, locationY } = event.nativeEvent;
          setOrigin({ x: locationX, y: locationY });
          scale.setValue(0);
          opacity.setValue(0.16);
          Animated.timing(scale, {
            toValue: 1,
            duration: 280,
            useNativeDriver: true,
          }).start();
        }
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        if (!nativeRipple)
          Animated.timing(opacity, {
            toValue: 0,
            duration: 160,
            useNativeDriver: true,
          }).start();
        onPressOut?.(event);
      }}
    >
      {(state) => (
        <>
          {typeof children === 'function' ? children(state) : children}
          {!nativeRipple && (
            <View pointerEvents="none" className="absolute inset-0">
              <Animated.View
                className="absolute h-64 w-64 rounded-full bg-neutral-500"
                style={{
                  left: origin.x - 128,
                  top: origin.y - 128,
                  opacity,
                  transform: [{ scale }],
                }}
              />
            </View>
          )}
        </>
      )}
    </NativePressable>
  );
}
