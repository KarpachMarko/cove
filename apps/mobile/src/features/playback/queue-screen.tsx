import { useTrackArtists } from '../search/track-artists';
import { memo, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { AudioLines, ChevronLeft } from 'lucide-react-native';
import Animated, {
  cancelAnimation,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import type { QueueEntry, QueueSong } from '@cove/core';
import {
  usePlaybackActions,
  usePlaybackArtwork,
  usePlaybackQueue,
  usePlaybackSummary,
} from './playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { DragHandle } from '../../components/ui/drag-handle';
import { IconButton } from '../../components/ui/button';
import { SortableList } from '../../components/ui/sortable-list';
import type { SortableRow } from '../../components/ui/sortable-list';
import { Text } from '../../components/ui/text';
import { Notice, Screen } from '../../components/ui/screen';
import { colors } from '../../theme/tokens';
import { QueueModeButtons } from './queue-mode-buttons';
import { useSongActions } from './song-actions';
import { SwipeTrack } from './swipe-track';
import { queueDropTarget } from './queue-drop';

const rowHeight = 64;
const keyForRow = (row: QueueEntry) => row.key;
const emptyQueue = <Notice title="Queue is empty" />;

function CurrentTrackIndicator() {
  const { playing, buffering } = usePlaybackSummary();
  const opacity = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  useEffect(() => {
    opacity.set(
      playing && !buffering
        ? withRepeat(
            withTiming(0.45, { duration: 650 }),
            -1,
            true,
            undefined,
            ReduceMotion.System,
          )
        : 1,
    );
    return () => cancelAnimation(opacity);
  }, [buffering, opacity, playing]);

  return (
    <Animated.View accessible={false} style={style}>
      <AudioLines size={21} color={colors.primary} />
    </Animated.View>
  );
}

const QueueTrack = memo(function QueueTrack({
  song,
  children,
  current = false,
  onPlay,
  onRemove,
}: {
  song: QueueSong;
  children?: ReactNode;
  current?: boolean;
  onRemove?: () => void;
  onPlay?: () => void;
}) {
  const artwork = usePlaybackArtwork();
  const artists = useTrackArtists(song.providerPlayback?.track);
  const openActions = useSongActions();
  const showActions = () => openActions({ song });
  const content = (
    <>
      <Artwork uri={artwork(song, 160)} />
      <View className="flex-1 gap-1">
        <Text
          variant="label"
          numberOfLines={1}
          className={current ? 'text-primary' : ''}
        >
          {song.title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {artists ?? song.artist}
        </Text>
      </View>
      {current && <CurrentTrackIndicator />}
    </>
  );

  const row = (body?: React.ComponentProps<typeof Pressable>) => (
    <View
      style={{ height: rowHeight }}
      className={`mx-2 flex-row items-center rounded-xl pl-2 ${current ? 'bg-secondary' : 'bg-background'}`}
    >
      {body ? (
        <Pressable
          {...body}
          accessibilityState={{ selected: current }}
          className="min-h-12 flex-1 flex-row items-center gap-3 pr-3"
        >
          {content}
        </Pressable>
      ) : (
        <View className="flex-1 flex-row items-center gap-3 pr-3">
          {content}
        </View>
      )}
      {children}
    </View>
  );
  if (!onPlay) return row();
  return (
    <SwipeTrack
      key={current ? 'current' : 'queued'}
      onRemove={onRemove}
      label={`Play ${song.title} by ${artists ?? song.artist}`}
      onPress={onPlay}
      showActions={showActions}
    >
      {(body) => row(body)}
    </SwipeTrack>
  );
});

function renderPreview(entry: QueueEntry) {
  return <QueueTrack song={entry.song} />;
}

export function QueueScreen({ onBack }: { onBack: () => void }) {
  const { entries, currentIndex, error } = usePlaybackQueue();
  // Keep the track in view with enough context to show what played before it.
  const [initialScrollIndex] = useState(() => Math.max(0, currentIndex - 2));
  const { move, enqueue, playEntry, remove } = usePlaybackActions();
  const firstUpcoming = currentIndex + 1;
  const upcomingCount = entries.length - firstUpcoming;
  const target = useCallback(
    (from: number, over: number) =>
      queueDropTarget(from, over, firstUpcoming, entries.length),
    [firstUpcoming, entries.length],
  );
  const reorder = useCallback(
    (from: number, to: number) => {
      const source = entries[from];
      if (!source) return;
      if (from < currentIndex) {
        enqueue(source.song, 'next');
        return;
      }
      const destination = entries[to];
      if (destination) move(source.key, destination.key);
    },
    [currentIndex, enqueue, entries, move],
  );
  const moveWithinUpcoming = useCallback(
    (from: number, to: number) =>
      reorder(from + firstUpcoming, to + firstUpcoming),
    [firstUpcoming, reorder],
  );
  const renderRow = useCallback(
    ({ item, index, dragHandleRef }: SortableRow<QueueEntry>) => (
      <QueueTrack
        song={item.song}
        current={index === currentIndex}
        onPlay={() => playEntry(item.key)}
        onRemove={index === currentIndex ? undefined : () => remove(item.key)}
      >
        {index !== currentIndex && (
          <DragHandle
            title={item.song.title}
            dragHandleRef={dragHandleRef}
            index={index - firstUpcoming}
            count={upcomingCount}
            move={moveWithinUpcoming}
            onPlayNext={
              index < currentIndex
                ? () => enqueue(item.song, 'next')
                : undefined
            }
          />
        )}
      </QueueTrack>
    ),
    [
      currentIndex,
      enqueue,
      firstUpcoming,
      moveWithinUpcoming,
      playEntry,
      remove,
      upcomingCount,
    ],
  );

  return (
    <Screen>
      <View className="flex-row items-center gap-2 px-2">
        <IconButton
          icon={ChevronLeft}
          tint={colors.foreground}
          label="Back to player"
          onPress={onBack}
        />
        <Text accessibilityRole="header" variant="heading" className="flex-1">
          Queue
        </Text>
        <QueueModeButtons />
      </View>
      {error && <Notice title="Playback issue" message={error} />}
      <SortableList
        data={entries}
        initialScrollIndex={
          initialScrollIndex < entries.length ? initialScrollIndex : undefined
        }
        keyExtractor={keyForRow}
        rowHeight={rowHeight}
        ListEmptyComponent={emptyQueue}
        renderItem={renderRow}
        renderPreview={renderPreview}
        getDropTarget={target}
        onDrop={reorder}
      />
    </Screen>
  );
}
