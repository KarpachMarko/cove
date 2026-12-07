import { useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable as NativePressable,
  View,
} from 'react-native';
import type { PressableProps } from 'react-native';

export function Pressable(props: PressableProps) {
  if (Platform.OS === 'android') {
    const { className = '', ...nativeProps } = props;
    return (
      <NativePressable
        {...nativeProps}
        className={`overflow-hidden ${className}`}
        android_ripple={{ color: '#80808029', foreground: true }}
      />
    );
  }
  return <AnimatedPressable {...props} />;
}

function AnimatedPressable({
  children,
  className = '',
  onPressIn,
  onPressOut,
  ...props
}: PressableProps) {
  const scale = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;
  const [origin, setOrigin] = useState({ x: 0, y: 0 });
  return (
    <NativePressable
      {...props}
      className={`overflow-hidden ${className}`}
      onPressIn={(event) => {
        const { locationX, locationY } = event.nativeEvent;
        setOrigin({ x: locationX, y: locationY });
        scale.setValue(0);
        opacity.setValue(0.16);
        Animated.timing(scale, {
          toValue: 1,
          duration: 280,
          useNativeDriver: true,
        }).start();
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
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
        </>
      )}
    </NativePressable>
  );
}
