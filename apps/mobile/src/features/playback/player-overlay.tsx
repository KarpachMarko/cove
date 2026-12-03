import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import { BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  measure,
  ReduceMotion,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ArrowLeft, ChevronDown } from 'lucide-react-native';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { PlayerScreen } from './player-screen';
import { QueueScreen } from './queue-screen';
import { usePlaybackQueue } from './playback-provider';

const PlayerPresentation = createContext<{
  open: (showQueue?: boolean) => void;
  setExpanded: (expanded: boolean) => void;
  position: ReturnType<typeof useSharedValue<number>>;
  height: ReturnType<typeof useSharedValue<number>>;
  frame: ReturnType<typeof useAnimatedRef<Animated.View>>;
} | null>(null);

const spring = {
  damping: 27,
  stiffness: 280,
  overshootClamping: true,
  reduceMotion: ReduceMotion.System,
};

export function PlayerOverlay({ children }: PropsWithChildren) {
  const { current } = usePlaybackQueue();
  const [expanded, setExpanded] = useState(false);
  const [queue, setQueue] = useState(false);
  const frame = useAnimatedRef<Animated.View>();
  const height = useSharedValue(10_000);
  const position = useSharedValue(10_000);
  const dismissOrigin = useSharedValue(0);
  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: position.get() }],
  }));

  const close = useCallback(() => {
    position.set(
      withSpring(height.get(), spring, (finished) => {
        if (finished) scheduleOnRN(setExpanded, false);
      }),
    );
  }, [height, position]);
  useEffect(() => {
    if (!expanded) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (queue) setQueue(false);
        else close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [close, expanded, queue]);

  const createDismiss = useCallback(
    () =>
      Gesture.Pan()
        .activeOffsetY(8)
        .failOffsetX([-18, 18])
        .onStart(() => {
          cancelAnimation(position);
          dismissOrigin.set(position.get());
        })
        .onUpdate(({ translationY }) => {
          position.set(
            Math.max(
              0,
              Math.min(dismissOrigin.get() + translationY, height.get()),
            ),
          );
        })
        .onEnd(({ translationY, velocityY }, successful) => {
          const collapse =
            successful &&
            dismissOrigin.get() + translationY + Math.max(0, velocityY) * 0.18 >
              height.get() * 0.25;
          position.set(
            withSpring(collapse ? height.get() : 0, spring, (finished) => {
              if (finished && collapse) scheduleOnRN(setExpanded, false);
            }),
          );
        }),
    [dismissOrigin, height, position],
  );
  const dismiss = useMemo(() => createDismiss(), [createDismiss]);
  const dismissArtwork = useMemo(() => createDismiss(), [createDismiss]);

  return (
    <PlayerPresentation.Provider
      value={{
        open(showQueue = false) {
          setQueue(showQueue);
          setExpanded(true);
          position.set(withSpring(0, spring));
        },
        setExpanded,
        position,
        height,
        frame,
      }}
    >
      <Animated.View
        ref={frame}
        className="flex-1 overflow-hidden"
        onLayout={({ nativeEvent }) => {
          const nextHeight = nativeEvent.layout.height;
          if (!expanded) position.set(nextHeight);
          height.set(nextHeight);
        }}
      >
        <View
          className="flex-1"
          importantForAccessibility={expanded ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={expanded}
        >
          {children}
        </View>
        {current && (
          <Animated.View
            pointerEvents={expanded ? 'auto' : 'none'}
            accessibilityViewIsModal={expanded}
            accessibilityElementsHidden={!expanded}
            importantForAccessibility={expanded ? 'yes' : 'no-hide-descendants'}
            className="absolute inset-0 bg-background"
            style={panelStyle}
          >
            <SafeAreaView edges={['bottom']} className="flex-1">
              {queue ? (
                <>
                  <View className="px-3">
                    <IconButton
                      icon={ArrowLeft}
                      label="Back to Now Playing"
                      onPress={() => setQueue(false)}
                    />
                  </View>
                  <QueueScreen />
                </>
              ) : (
                <>
                  <GestureDetector gesture={dismiss}>
                    <View
                      collapsable={false}
                      className="min-h-16 flex-row items-center gap-2 px-3"
                    >
                      <IconButton
                        icon={ChevronDown}
                        label="Close Now Playing"
                        onPress={close}
                      />
                      <View className="flex-1 items-center pr-12">
                        <View className="mb-1 h-1 w-9 rounded-full bg-line" />
                        <Text variant="caption" accessibilityRole="header">
                          Now Playing
                        </Text>
                      </View>
                    </View>
                  </GestureDetector>
                  <PlayerScreen
                    expanded={expanded}
                    onQueue={() => setQueue(true)}
                    dismissArtwork={dismissArtwork}
                  />
                </>
              )}
            </SafeAreaView>
          </Animated.View>
        )}
      </Animated.View>
    </PlayerPresentation.Provider>
  );
}

export function MiniPlayerGesture({ children }: PropsWithChildren) {
  const presentation = useContext(PlayerPresentation);
  if (!presentation) throw new Error('Player overlay is missing.');
  const { setExpanded, position, height, frame } = presentation;
  const trigger = useAnimatedRef<Animated.View>();
  const origin = useSharedValue(0);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-8)
        .failOffsetX([-18, 18])
        .onStart(() => {
          cancelAnimation(position);
          const row = measure(trigger);
          const root = measure(frame);
          origin.set(row && root ? row.pageY - root.pageY : height.get());
        })
        .onUpdate(({ translationY }) => {
          position.set(
            Math.max(0, Math.min(origin.get() + translationY, height.get())),
          );
        })
        .onEnd(({ translationY, velocityY }, successful) => {
          if (
            successful &&
            -translationY + Math.max(0, -velocityY) * 0.18 > 70
          ) {
            position.set(withSpring(0, spring));
            scheduleOnRN(setExpanded, true);
          } else {
            position.set(withSpring(height.get(), spring));
          }
        }),
    [frame, height, origin, position, setExpanded, trigger],
  );
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View ref={trigger} collapsable={false} className="flex-1">
        {children}
      </Animated.View>
    </GestureDetector>
  );
}

export function useOpenPlayer() {
  const presentation = useContext(PlayerPresentation);
  if (!presentation) throw new Error('Player overlay is missing.');
  return presentation.open;
}
