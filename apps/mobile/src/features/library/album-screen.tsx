import { useCallback } from 'react';
import type { Song } from '@cove/core';
import { FlatList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useServices } from '../../app/session';
import {
  usePlaybackActions,
  usePlaybackBusy,
} from '../playback/playback-provider';
import { TrackRow } from '../playback/track-row';
import { Text } from '../../components/ui/text';
import { Artwork } from '../../components/ui/artwork';
import { Button } from '../../components/ui/button';
import { Loading, Notice, Screen } from '../../components/ui/screen';
export function AlbumScreen({ id }: { id: string }) {
  const { library } = useServices();
  const playback = usePlaybackActions();
  const busy = usePlaybackBusy();
  const query = useQuery({
    queryKey: ['library', 'album', id],
    queryFn: ({ signal }) => library.album(id, signal),
  });
  const playTrack = useCallback(
    (_: Song, index: number) => {
      if (query.data) playback.play(query.data.song, index);
    },
    [playback, query.data],
  );
  if (query.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (query.isError)
    return (
      <Screen>
        <Notice
          title="Could not load this album"
          message={query.error.message}
          retry={() => {
            void query.refetch();
          }}
        />
      </Screen>
    );
  const album = query.data;
  return (
    <Screen>
      <FlatList
        data={album.song}
        keyExtractor={(song, index) => `${song.id}:${index}`}
        ListHeaderComponent={
          <>
            <View className="mx-auto w-full max-w-[230px] px-3">
              <Artwork
                uri={library.artwork(album.coverArt, 800)}
                size="large"
              />
            </View>
            <View className="items-center gap-1 px-5 pb-4 pt-3">
              <Text
                variant="heading"
                accessibilityRole="header"
                className="text-center text-2xl"
              >
                {album.name}
              </Text>
              <Text className="text-center text-primary">{album.artist}</Text>
              <Text variant="caption">{album.song.length} songs</Text>
            </View>
            <View className="flex-row gap-3 px-5 pb-5">
              <Button
                className="flex-1"
                variant="secondary"
                disabled={!album.song.length || busy}
                onPress={() => playback.play(album.song)}
              >
                Play
              </Button>
              <Button
                className="flex-1"
                variant="secondary"
                disabled={!album.song.length || busy}
                onPress={() => playback.play(album.song, 0, true)}
              >
                Shuffle
              </Button>
            </View>
          </>
        }
        ListEmptyComponent={<Notice title="This album has no tracks" />}
        renderItem={({ item, index }) => (
          <TrackRow
            song={item}
            trackNumber={item.track || index + 1}
            onPlay={playTrack}
            playbackIndex={index}
          />
        )}
      />
    </Screen>
  );
}
