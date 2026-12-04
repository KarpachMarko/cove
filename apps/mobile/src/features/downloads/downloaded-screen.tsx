import { FlatList, View } from 'react-native';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { Notice, PageHeading, Screen } from '../../components/ui/screen';
import { TrackRow } from '../playback/track-row';
import { usePlaybackActions } from '../playback/playback-provider';
import { useDownloads } from './downloads';
export function DownloadedScreen() {
  const { saved, transfers, download, cancel } = useDownloads();
  const { play } = usePlaybackActions();
  const copies = saved.data ?? [];
  const songs = copies.map((copy) => copy.song);
  return (
    <Screen>
      <FlatList
        data={copies}
        keyExtractor={(copy) => copy.song.id}
        ListHeaderComponent={
          <>
            <PageHeading title="Downloaded" />
            <View className="gap-3 px-5 pb-4">
              <Text variant="caption">
                {copies.length} songs ·{' '}
                {(
                  copies.reduce((sum, copy) => sum + copy.bytes, 0) /
                  1024 /
                  1024
                ).toFixed(1)}{' '}
                MB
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
              {transfers.map((transfer) => (
                <View
                  key={transfer.song.id}
                  className="gap-2 rounded-xl border border-line p-3"
                >
                  <Text>{transfer.song.title}</Text>
                  <Text variant="caption">
                    {transfer.state === 'failed'
                      ? transfer.blockedByNetwork
                        ? 'Waiting for an allowed network. Retry when connected.'
                        : transfer.lowSpace
                          ? 'Not enough free storage. Free up space and retry.'
                          : 'Download failed. Check your connection and server transcoding, then retry.'
                      : transfer.state === 'queued'
                        ? 'Waiting to download'
                        : transfer.total
                          ? `${Math.floor((transfer.bytes / transfer.total) * 100)}%`
                          : `${(transfer.bytes / 1024 / 1024).toFixed(1)} MB downloaded`}
                  </Text>
                  <Button
                    variant="secondary"
                    onPress={() =>
                      transfer.state === 'failed'
                        ? download.mutate(transfer.song)
                        : cancel(transfer.song.id)
                    }
                  >
                    {transfer.state === 'failed' ? 'Retry' : 'Cancel download'}
                  </Button>
                </View>
              ))}
            </View>
          </>
        }
        ListEmptyComponent={
          <Notice
            title="No downloads yet"
            message="Choose Download from a song’s menu to listen without a connection."
          />
        }
        renderItem={({ item, index }) => (
          <TrackRow
            song={item.song}
            playbackIndex={index}
            onPlay={(_, selected) => play(songs, selected)}
            trailing={
              <Text variant="caption">
                {item.quality === 'original'
                  ? 'Original'
                  : item.quality === 'high'
                    ? '320'
                    : '128'}
              </Text>
            }
          />
        )}
      />
    </Screen>
  );
}
