import { useBrowse } from '../downloads/offline-library';
import { ProviderSearchButton } from '../search/provider-search-button';
import { useSongActions } from '../playback/song-actions';
import { useCallback } from 'react';
import type { Song } from '@cove/core';
import { FlatList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';

import {
  usePlaybackActions,
  usePlaybackBusy,
} from '../playback/playback-provider';
import { MediaLabel, useMediaLinks } from './media-links';
import { TrackRow } from '../playback/track-row';
import { Text } from '../../components/ui/text';
import { Artwork } from '../../components/ui/artwork';
import { MoreHorizontal } from 'lucide-react-native';
import { Button, IconButton } from '../../components/ui/button';
import { Loading, Notice, Screen } from '../../components/ui/screen';
export function AlbumScreen({ id }: { id: string }) {
  const links = useMediaLinks();
  const openActions = useSongActions();
  const { library, browse, prefix, options, offline } = useBrowse();
  const playback = usePlaybackActions();
  const busy = usePlaybackBusy();
  const query = useQuery({
    ...options,
    queryKey: [...prefix, 'album', id],
    queryFn: ({ signal }) => browse.album(id, signal),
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
            <View className="items-center gap-1 px-16 pb-4 pt-3">
              <View className="absolute right-4 top-1">
                <IconButton
                  icon={MoreHorizontal}
                  label={`Actions for ${album.name}`}
                  onPress={() => openActions({ album })}
                />
              </View>
              <Text
                variant="heading"
                accessibilityRole="header"
                className="text-center text-2xl"
              >
                {album.name}
              </Text>
              <View className="items-center">
                <MediaLabel
                  className="text-center text-primary"
                  onPress={links.libraryArtist(
                    album.artist,
                    album.artistId ??
                      album.song.find(
                        (song) => song.artist === album.artist && song.artistId,
                      )?.artistId,
                  )}
                >
                  {album.artist}
                </MediaLabel>
              </View>
              <Text variant="caption">{album.song.length} songs</Text>
            </View>
            {!offline && (
              <ProviderSearchButton query={`${album.artist} ${album.name}`} />
            )}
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
