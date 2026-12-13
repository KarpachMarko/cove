import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import type { QueueSong, Song } from '@cove/core';
import { SongActionsProvider } from './song-actions';
import { BackHandler, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  measure,
  useAnimatedRef,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { ChevronDown, ListMusic, Mic2 } from 'lucide-react-native';
import { IconButton } from '../../components/ui/button';
import { PlayerScreen } from './player-screen';
import { LyricsScreen } from './lyrics-screen';
import { useTrackSwipe } from './track-gestures';
import { QueueScreen } from './queue-screen';
import { usePlaybackQueue } from './playback-provider';
import type { AudioStatus } from '../../platform/audio.types';

type PlayerPanel = 'player' | 'queue' | 'lyrics';

export type PlayerPreview = {
  song: QueueSong;
  status: AudioStatus;
  loading: boolean;
  error?: string;
  toggle: () => void;
  seek: (seconds: number) => void;
};

const PlayerPreviewContext = createContext<{
  preview?: PlayerPreview;
  setPreview: (preview: PlayerPreview | undefined) => void;
} | null>(null);

export function usePlayerPreview() {
  const value = useContext(PlayerPreviewContext);
  if (!value) throw new Error('Player overlay is missing.');
  return value;
}

const PlayerPresentation = createContext<{
  open: (panel?: PlayerPanel) => void;
  expand: () => void;
  animateOpen: (fromGesture?: boolean) => void;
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

export function PlayerOverlay({
  children,
  onReplaceSong,
}: PropsWithChildren<{ onReplaceSong: (song: Song) => void }>) {
  const { current } = usePlaybackQueue();
  const [preview, setPreview] = useState<PlayerPreview>();
  const previewContext = useMemo(() => ({ preview, setPreview }), [preview]);
  const previewing = Boolean(preview);
  const [expanded, setExpanded] = useState(false);
  const [artworkReady, setArtworkReady] = useState(false);
  const [panel, setPanel] = useState<PlayerPanel>('player');
  const showQueue = useCallback(() => setPanel('queue'), []);
  const expand = useCallback(() => {
    setPanel('player');
    setExpanded(true);
  }, []);
  const frame = useAnimatedRef<Animated.View>();
  const height = useSharedValue(10_000);
  const position = useSharedValue(10_000);
  const dismissOrigin = useSharedValue(0);
  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: position.get() }],
  }));

  const collapse = useCallback(() => {
    setExpanded(false);
    setArtworkReady(false);
  }, []);
  const animateOpen = useCallback(
    (fromGesture = false) => {
      'worklet';
      const onFinish = (finished?: boolean) => {
        if (finished) scheduleOnRN(setArtworkReady, true);
      };
      position.set(
        fromGesture
          ? withSpring(0, spring, onFinish)
          : withTiming(
              0,
              {
                duration: 180,
                easing: Easing.out(Easing.cubic),
                reduceMotion: ReduceMotion.System,
              },
              onFinish,
            ),
      );
    },
    [position],
  );
  const open = useCallback(
    (nextPanel: PlayerPanel = 'player') => {
      setPanel(previewing ? 'player' : nextPanel);
      setExpanded(true);
      animateOpen();
    },
    [animateOpen, previewing],
  );
  const presentation = useMemo(
    () => ({ expand, animateOpen, position, height, frame, open }),
    [expand, animateOpen, position, height, frame, open],
  );

  const close = useCallback(() => {
    position.set(
      withSpring(height.get(), spring, (finished) => {
        if (finished) scheduleOnRN(collapse);
      }),
    );
  }, [collapse, height, position]);
  useEffect(() => {
    if (!expanded) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        if (!previewing && panel !== 'player') setPanel('player');
        else close();
        return true;
      },
    );
    return () => subscription.remove();
  }, [close, expanded, panel, previewing]);

  useEffect(() => {
    if (expanded && !current && !preview) close();
  }, [close, current, expanded, preview]);

  const createDismiss = useCallback(
    () =>
      Gesture.Pan()
        .activeOffsetY(8)
        .failOffsetY(-8)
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
          const shouldCollapse =
            successful &&
            dismissOrigin.get() + translationY + Math.max(0, velocityY) * 0.18 >
              height.get() * 0.25;
          position.set(
            withSpring(
              shouldCollapse ? height.get() : 0,
              spring,
              (finished) => {
                if (finished && shouldCollapse) scheduleOnRN(collapse);
              },
            ),
          );
        }),
    [collapse, dismissOrigin, height, position],
  );
  const dismiss = useMemo(() => createDismiss(), [createDismiss]);
  const replaceSong = useCallback(
    (song: Song) => {
      close();
      onReplaceSong(song);
    },
    [close, onReplaceSong],
  );

  return (
    <PlayerPresentation.Provider value={presentation}>
      <PlayerPreviewContext.Provider value={previewContext}>
        <SongActionsProvider currentSong={current} onReplaceSong={replaceSong}>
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
              importantForAccessibility={
                expanded ? 'no-hide-descendants' : 'auto'
              }
              accessibilityElementsHidden={expanded}
            >
              {children}
            </View>
            {(preview || current) && (
              <Animated.View
                pointerEvents={expanded ? 'auto' : 'none'}
                accessibilityViewIsModal={expanded}
                accessibilityElementsHidden={!expanded}
                importantForAccessibility={
                  expanded ? 'yes' : 'no-hide-descendants'
                }
                className="absolute inset-0 bg-background"
                style={panelStyle}
              >
                <SafeAreaView edges={['bottom']} className="flex-1">
                  {!preview && panel === 'queue' ? (
                    <QueueScreen onBack={() => setPanel('player')} />
                  ) : !preview && panel === 'lyrics' ? (
                    <LyricsScreen onBack={() => setPanel('player')} />
                  ) : (
                    <>
                      <GestureDetector gesture={dismiss}>
                        <View
                          collapsable={false}
                          className="min-h-14 flex-row items-center justify-between px-3"
                        >
                          <IconButton
                            icon={ChevronDown}
                            label="Close player"
                            onPress={close}
                          />
                          <View
                            pointerEvents="none"
                            className="absolute inset-0 items-center justify-center"
                          >
                            <View className="h-1 w-9 rounded-full bg-line" />
                          </View>
                          {!preview && (
                            <View className="flex-row items-center">
                              <IconButton
                                icon={Mic2}
                                label="View lyrics"
                                onPress={() => setPanel('lyrics')}
                              />
                              <IconButton
                                icon={ListMusic}
                                label="View queue"
                                onPress={showQueue}
                              />
                            </View>
                          )}
                        </View>
                      </GestureDetector>
                      <PlayerScreen
                        artworkReady={artworkReady}
                        preview={preview}
                        createDismiss={createDismiss}
                        onShowQueue={showQueue}
                        onNavigate={close}
                      />
                    </>
                  )}
                </SafeAreaView>
              </Animated.View>
            )}
          </Animated.View>
        </SongActionsProvider>
      </PlayerPreviewContext.Provider>
    </PlayerPresentation.Provider>
  );
}

export function MiniPlayerGesture({
  children,
  preview,
}: PropsWithChildren<{ preview?: boolean }>) {
  const presentation = useContext(PlayerPresentation);
  if (!presentation) throw new Error('Player overlay is missing.');
  const { animateOpen, expand, position, height, frame } = presentation;
  const { pan, style } = useTrackSwipe();
  const bar = useAnimatedRef<Animated.View>();
  const origin = useSharedValue(0);
  const expandPan = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-8)
        .failOffsetX([-18, 18])
        .onTouchesDown(({ changedTouches }, manager) => {
          // The cover occupies the first 48dp after the 8dp leading padding.
          const touch = changedTouches[0];
          if (touch && touch.x >= 8 && touch.x <= 56) manager.fail();
        })
        .onStart(() => {
          cancelAnimation(position);
          const row = measure(bar);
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
            animateOpen(true);
            scheduleOnRN(expand);
          } else {
            position.set(withSpring(height.get(), spring));
          }
        }),
    [animateOpen, bar, expand, frame, height, origin, position],
  );
  const gestures = useMemo(
    () => (preview ? expandPan : Gesture.Race(pan, expandPan)),
    [pan, expandPan, preview],
  );
  return (
    <GestureDetector gesture={gestures}>
      <Animated.View
        ref={bar}
        collapsable={false}
        style={style}
        className="mx-3 mb-2 flex-row items-center gap-1 rounded-2xl bg-secondary px-2 py-1"
      >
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
