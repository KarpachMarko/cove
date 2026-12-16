import { useBrowse } from './offline-library';
import { useEffect } from 'react';
import { FlatList, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { RotateCcw, X } from 'lucide-react-native';
import { Artwork } from '../../components/ui/artwork';

import { Button, IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
import { TrackRow } from '../playback/track-row';
import { usePlaybackActions } from '../playback/playback-provider';
import { useDownloads } from './downloads';
import { formatDownloadSize } from './download-model';
import type { Download, Transfer } from './download-model';
type DownloadRow =
  | { kind: 'transfer'; transfer: Transfer }
  | { kind: 'saved'; copy: Download; playbackIndex: number };

function TransferProgress({
  percent,
  indeterminate,
}: {
  percent: number;
  indeterminate: boolean;
}) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (!indeterminate) return;
    pulse.set(withRepeat(withTiming(0.35, { duration: 650 }), -1, true));
    return () => cancelAnimation(pulse);
  }, [indeterminate, pulse]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.get() }));
  return (
    <View
      className="h-1 overflow-hidden rounded-full bg-secondary"
      accessibilityRole="progressbar"
      accessibilityLabel="Download progress"
      accessibilityValue={
        indeterminate
          ? { text: 'Downloading' }
          : { min: 0, max: 100, now: percent }
      }
    >
      {indeterminate ? (
        <Animated.View
          className="h-full w-1/3 rounded-full bg-primary"
          style={style}
        />
      ) : (
        <View
          className="h-full rounded-full bg-primary"
          style={{ width: `${percent}%` }}
        />
      )}
    </View>
  );
}

function TransferRow({
  transfer,
  cancel,
  retry,
}: {
  transfer: Transfer;
  cancel: () => void;
  retry: () => void;
}) {
  const { library, offline } = useBrowse();
  const { song, total, bytes, state } = transfer;
  const failed = state === 'failed';
  const percent = total ? Math.min(100, Math.floor((bytes / total) * 100)) : 0;
  const status = failed
    ? transfer.blockedByNetwork
      ? 'Waiting for an allowed network'
      : transfer.lowSpace
        ? 'Not enough free storage'
        : 'Download failed'
    : state === 'queued'
      ? 'Queued'
      : total
        ? `${percent}% · ${formatDownloadSize(bytes)} of ${formatDownloadSize(total)}`
        : `${formatDownloadSize(bytes)} downloaded`;

  return (
    <View className="min-h-16 flex-row items-center gap-3 border-b border-line px-5 py-2">
      <Artwork uri={library.artwork(song.coverArt, 160)} />
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="label" numberOfLines={1}>
          {song.title}
        </Text>
        <Text variant="caption" numberOfLines={1}>
          {status}
        </Text>
        {!failed && (
          <TransferProgress
            percent={percent}
            indeterminate={state === 'downloading' && !total}
          />
        )}
      </View>
      <IconButton
        disabled={offline && failed}
        icon={failed ? RotateCcw : X}
        label={
          failed
            ? `Retry download of ${song.title}`
            : `Cancel download of ${song.title}`
        }
        onPress={failed ? retry : cancel}
      />
    </View>
  );
}

export function DownloadedScreen() {
  const { saved, transfers, download, cancel } = useDownloads();
  const { play } = usePlaybackActions();
  const copies = saved.data ?? [];
  const songs = copies.map((copy) => copy.song);
  const transferring = new Set(
    transfers
      .filter((transfer) => transfer.state !== 'failed')
      .map(({ song }) => song.id),
  );
  const rows: DownloadRow[] = [
    ...transfers.map((transfer) => ({ kind: 'transfer' as const, transfer })),
    ...copies.flatMap((copy, playbackIndex) =>
      transferring.has(copy.song.id)
        ? []
        : [{ kind: 'saved' as const, copy, playbackIndex }],
    ),
  ];
  return (
    <Screen>
      <FlatList
        data={rows}
        keyExtractor={(row) =>
          row.kind === 'transfer'
            ? `${row.kind}:${row.transfer.song.id}`
            : `${row.kind}:${row.copy.song.id}`
        }
        ListHeaderComponent={
          <>
            <PageHeading title="Downloaded" />
            <View className="gap-3 px-5 pb-4">
              <Text variant="caption">
                {copies.length} {copies.length === 1 ? 'song' : 'songs'} ·{' '}
                {formatDownloadSize(
                  copies.reduce((sum, copy) => sum + copy.bytes, 0),
                )}{' '}
                used
              </Text>
              <Text variant="caption">
                Removed copies are freed when Cove next starts, so queued songs
                can finish playing.
              </Text>
              <View className="flex-row gap-3">
                <Button disabled={!songs.length} onPress={() => play(songs)}>
                  Play
                </Button>
                <Button
                  disabled={!songs.length}
                  variant="secondary"
                  onPress={() => play(songs, 0, true)}
                >
                  Shuffle
                </Button>
              </View>
            </View>
          </>
        }
        ListEmptyComponent={
          saved.isPending ? (
            <Loading />
          ) : saved.isError ? (
            <Notice
              title="Could not open offline library"
              message="Your downloads could not be read."
              retry={() => {
                void saved.refetch();
              }}
            />
          ) : (
            <Notice
              title="No downloads yet"
              message="Choose Download from a song’s menu to listen without a connection."
            />
          )
        }
        renderItem={({ item }) =>
          item.kind === 'transfer' ? (
            <TransferRow
              transfer={item.transfer}
              retry={() => download.mutate(item.transfer.song)}
              cancel={() => cancel(item.transfer.song.id)}
            />
          ) : (
            <TrackRow
              song={item.copy.song}
              playbackIndex={item.playbackIndex}
              onPlay={(_, selected) => play(songs, selected)}
              trailing={
                <View className="items-end">
                  <Text variant="caption">
                    {formatDownloadSize(item.copy.bytes)}
                  </Text>
                  <Text variant="caption">
                    {item.copy.quality === 'original'
                      ? 'Original'
                      : item.copy.quality === 'high'
                        ? '320'
                        : '128'}
                  </Text>
                </View>
              }
            />
          )
        }
      />
    </Screen>
  );
}
