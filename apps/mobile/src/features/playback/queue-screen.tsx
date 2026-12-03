import { memo, useCallback, useMemo } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { QueueEntry, QueueSong } from '@cove/core';
import { usePlaybackActions, usePlaybackQueue } from './playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { DragHandle } from '../../components/ui/drag-handle';
import { SortableList } from '../../components/ui/sortable-list';
import type { SortableRow } from '../../components/ui/sortable-list';
import { Text } from '../../components/ui/text';
import { Notice, Screen } from '../../components/ui/screen';
import { usePlaybackArtwork } from './playback-provider';
import { queueDropTarget } from './queue-drop';

type QueueRow =
  | { kind: 'heading'; key: string; label: string }
  | { kind: 'history' | 'upcoming'; key: string; entry: QueueEntry };
const rowHeight = 72;

const keyForRow = (row: QueueRow) => row.key;
const emptyUpcoming = <Notice title="No upcoming tracks" />;

const QueueTrack = memo(function QueueTrack({
  song,
  children,
  highlighted,
}: {
  song: QueueSong;
  children?: ReactNode;
  highlighted?: boolean;
}) {
  const artwork = usePlaybackArtwork();
  return (
    <View
      style={{ height: rowHeight }}
      className={`flex-row items-center gap-3 border-b border-line px-5 py-2 ${highlighted ? 'bg-secondary' : 'bg-background'}`}
    >
      <Artwork uri={artwork(song, 160)} />
      <View className="flex-1 gap-1">
        <Text variant="label" numberOfLines={1}>
          {song.title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {song.artist}
        </Text>
      </View>
      {children}
    </View>
  );
});

function renderPreview(row: QueueRow) {
  return row.kind === 'heading' ? null : (
    <QueueTrack song={row.entry.song} highlighted />
  );
}

export function QueueScreen() {
  const { entries, current, played, currentIndex, error } = usePlaybackQueue();
  const { move, enqueue } = usePlaybackActions();
  const firstUpcoming = Math.min(entries.length, Math.max(0, currentIndex + 1));
  const upcomingCount = entries.length - firstUpcoming;
  const rows = useMemo<QueueRow[]>(
    () => [
      ...(played.length
        ? [{ kind: 'heading' as const, key: 'history', label: 'Played' }]
        : []),
      ...played.map((entry) => ({
        kind: 'history' as const,
        key: entry.key,
        entry,
      })),
      { kind: 'heading', key: 'upcoming', label: 'Up Next' },
      ...entries.slice(firstUpcoming).map((entry) => ({
        kind: 'upcoming' as const,
        key: entry.key,
        entry,
      })),
    ],
    [played, entries, firstUpcoming],
  );
  const upcomingStart = rows.length - upcomingCount;
  const target = useCallback(
    (from: number, over: number) =>
      queueDropTarget(from, over, upcomingStart, rows.length),
    [upcomingStart, rows.length],
  );
  const reorder = useCallback(
    (from: number, to: number) => {
      const source = rows[from];
      if (!source || source.kind === 'heading') return;
      if (source.kind === 'history') {
        enqueue(source.entry.song, 'next');
        return;
      }
      const destination = rows[to];
      if (destination?.kind === 'upcoming')
        move(source.entry.key, destination.entry.key);
    },
    [enqueue, move, rows],
  );
  const moveWithinUpcoming = useCallback(
    (from: number, to: number) => {
      reorder(from + upcomingStart, to + upcomingStart);
    },
    [reorder, upcomingStart],
  );

  const renderRow = useCallback(
    ({ item: row, index, dragHandleRef }: SortableRow<QueueRow>) => {
      if (row.kind === 'heading') {
        return (
          <View className="flex-1 justify-center border-y border-line bg-secondary px-5">
            <Text variant="heading" accessibilityRole="header">
              {row.label}
            </Text>
          </View>
        );
      }
      const song = row.entry.song;
      return (
        <QueueTrack song={song}>
          <DragHandle
            title={song.title}
            dragHandleRef={dragHandleRef}
            index={index - upcomingStart}
            count={upcomingCount}
            move={moveWithinUpcoming}
            onPlayNext={
              row.kind === 'history' ? () => enqueue(song, 'next') : undefined
            }
          />
        </QueueTrack>
      );
    },
    [enqueue, moveWithinUpcoming, upcomingCount, upcomingStart],
  );

  return (
    <Screen>
      {error && <Notice title="Playback issue" message={error} />}
      {current && (
        <View className="pb-2">
          <Text variant="caption" className="px-5 pb-1 font-semibold">
            Now playing
          </Text>
          <QueueTrack song={current} highlighted />
        </View>
      )}
      <SortableList
        data={rows}
        keyExtractor={keyForRow}
        rowHeight={rowHeight}
        ListFooterComponent={upcomingCount === 0 ? emptyUpcoming : undefined}
        renderItem={renderRow}
        renderPreview={renderPreview}
        getDropTarget={target}
        onDrop={reorder}
      />
    </Screen>
  );
}
