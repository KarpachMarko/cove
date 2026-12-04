import { Animated, PanResponder, View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { ListEnd, ListStart, MoreHorizontal } from 'lucide-react-native';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import type { Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Artwork } from '../../components/ui/artwork';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { IconButton } from '../../components/ui/button';
import { usePlaybackActions } from './playback-provider';
import { useSongActions } from './song-actions';
const actionWidth = 88;
const swipeWidth = actionWidth * 2;

export const TrackRow = memo(function TrackRow({
  song,
  onPlay,
  trailing,
  trackNumber,
  playbackIndex,
  excludePlaylistId,
  onRemoveFromPlaylist,
}: {
  song: Song;
  onPlay?: (song: Song, index: number) => void;
  trailing?: React.ReactNode;
  trackNumber?: number;
  playbackIndex?: number;
  excludePlaylistId?: string;
  onRemoveFromPlaylist?: () => void;
}) {
  const { library } = useServices();
  const playback = usePlaybackActions();
  const openActions = useSongActions();
  const showActions = () =>
    openActions({ song, excludePlaylistId, onRemoveFromPlaylist });
  const [offset] = useState(() => new Animated.Value(0));
  const [open, setOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const armThreshold = useRef(false);
  const rowWidth = useRef(0);
  const { enqueue } = playback;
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
          enqueue(song, 'next');
          settle(false);
        } else {
          settle(open ? dx > -42 : dx > 48);
        }
      },
      onPanResponderTerminate: () => settle(open),
    });
  }, [enqueue, offset, open, settle, song]);
  return (
    <View
      className="overflow-hidden border-b border-line"
      onLayout={({ nativeEvent }) => {
        rowWidth.current = nativeEvent.layout.width;
      }}
      {...swipe.panHandlers}
    >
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
              { action: 'last', label: 'Play last', icon: ListEnd },
            ] as const
          ).map(({ action, label, icon: Icon }) => (
            <Pressable
              key={action}
              accessibilityRole="button"
              onPress={() => {
                playback.enqueue(song, action);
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
      <Animated.View
        style={{ transform: [{ translateX: offset }] }}
        className="flex-row items-center gap-1 bg-background px-5 py-1"
      >
        <Pressable
          onPress={() => {
            if (open) settle(false);
            else if (onPlay) onPlay(song, playbackIndex ?? 0);
            else playback.play([song]);
          }}
          onLongPress={showActions}
          accessibilityRole="button"
          accessibilityActions={[{ name: 'longpress', label: 'Song actions' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            if (nativeEvent.actionName === 'longpress') showActions();
          }}
          accessibilityLabel={`Play ${song.title} by ${song.artist}`}
          className="min-h-14 flex-1 flex-row items-center gap-3 py-1"
        >
          {trackNumber !== undefined ? (
            <Text variant="caption" className="w-7 text-center">
              {trackNumber}
            </Text>
          ) : (
            <Artwork uri={library.artwork(song.coverArt, 160)} />
          )}
          <View className="flex-1 gap-1">
            <Text numberOfLines={1}>{song.title}</Text>
            <Text variant="caption" numberOfLines={1}>
              {song.artist}
            </Text>
          </View>
        </Pressable>
        {trailing}
        <IconButton
          icon={MoreHorizontal}
          label={`Actions for ${song.title}`}
          tint={colors.foreground}
          onPress={open ? () => settle(false) : showActions}
        />
      </Animated.View>
    </View>
  );
});
