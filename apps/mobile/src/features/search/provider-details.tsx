import { useBrowse } from '../downloads/offline-library';
import { FlatList, View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ProviderAlbum, ProviderArtist } from '@cove/core';
import type { RootStackParams } from '../../app/navigation-types';
import { useSongActions } from '../playback/song-actions';
import {
  useCatalog,
  useLibrarySongs,
  useProviderAlbum,
} from './provider-catalog';
import { Artwork } from '../../components/ui/artwork';
import { CatalogHeading } from '../../components/ui/catalog-heading';
import { Loading, Notice, Screen } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { artistReleaseSections } from '../library/artist-releases';
import { MediaLabel, useMediaLinks } from '../library/media-links';
import { libraryMatch } from '@cove/core';
import { Button } from '../../components/ui/button';
import {
  providerSong,
  usePlaybackActions,
} from '../playback/playback-provider';
import { playable, providerQueue } from './provider-playback';
import { useVisibleRows } from './track-artists';
import { ProviderRow } from './provider-row';

export function ProviderArtistScreen({ artist }: { artist: ProviderArtist }) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const catalog = useCatalog(artist.target, 'deezer');
  const songs = useLibrarySongs(artist.name).data ?? [];
  const openActions = useSongActions();
  const { visible, onViewableItemsChanged } = useVisibleRows();
  const { offline } = useBrowse();
  if (offline)
    return (
      <Screen>
        <Notice title="Connect to browse this provider" />
      </Screen>
    );
  return (
    <Screen>
      <FlatList
        onViewableItemsChanged={onViewableItemsChanged}
        data={catalog.data?.tracks ?? []}
        keyExtractor={(track) => track.target}
        ListHeaderComponent={
          <>
            <CatalogHeading
              name={catalog.data?.artist?.name ?? artist.name}
              subtitle="Artist · Deezer"
              artwork={catalog.data?.artist?.artwork || artist.artwork}
            />
            {catalog.data?.warnings.map((warning) => (
              <View key={warning} className="px-5 pt-3">
                <Text variant="caption">{warning}</Text>
              </View>
            ))}
            {!!catalog.data?.tracks.length && (
              <Text
                variant="heading"
                accessibilityRole="header"
                className="px-5 pt-6"
              >
                Top Songs
              </Text>
            )}
          </>
        }
        ListEmptyComponent={
          catalog.isPending ? (
            <Loading />
          ) : catalog.isError ? (
            <Notice
              title="Could not load this artist"
              message={catalog.error.message}
              retry={() => {
                void catalog.refetch();
              }}
            />
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <ProviderRow
            visible={visible.has(index)}
            match={libraryMatch(item, songs)}
            track={{
              ...item,
              artistTarget:
                item.artistTarget ??
                (item.artist === artist.name ? artist.target : undefined),
            }}
          />
        )}
        ListFooterComponent={
          <>
            {artistReleaseSections(
              catalog.data?.albums ?? [],
              ({ releaseType }) => (releaseType ? [releaseType] : []),
              ({ releaseDate }) => releaseDate,
            ).map(({ title, data }) => (
              <View key={title} className="gap-3 py-6">
                <Text
                  variant="heading"
                  accessibilityRole="header"
                  className="px-5"
                >
                  {title}
                </Text>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerClassName="gap-3 px-5"
                  data={data}
                  keyExtractor={(album) => album.target}
                  renderItem={({ item: album }) => (
                    <Pressable
                      accessibilityRole="button"
                      className="w-36 gap-2"
                      onLongPress={() => openActions({ providerAlbum: album })}
                      accessibilityActions={[
                        { name: 'longpress', label: 'Album actions' },
                      ]}
                      onAccessibilityAction={({ nativeEvent }) => {
                        if (nativeEvent.actionName === 'longpress')
                          openActions({ providerAlbum: album });
                      }}
                      onPress={() =>
                        navigation.navigate('ProviderAlbum', {
                          album: {
                            ...album,
                            artistTarget:
                              album.artistTarget ??
                              (album.artist === artist.name
                                ? artist.target
                                : undefined),
                          },
                        })
                      }
                    >
                      <Artwork uri={album.artwork} size="large" />
                      <Text variant="label" numberOfLines={2}>
                        {album.title}
                      </Text>
                      {album.releaseDate && (
                        <Text variant="caption">
                          {album.releaseDate.slice(0, 4)}
                        </Text>
                      )}
                    </Pressable>
                  )}
                />
              </View>
            ))}
          </>
        }
      />
    </Screen>
  );
}

export function ProviderAlbumScreen({ album }: { album: ProviderAlbum }) {
  const { catalog, rows } = useProviderAlbum(album);
  const openActions = useSongActions();
  const { visible, onViewableItemsChanged } = useVisibleRows();
  const playback = usePlaybackActions();
  function play(index = 0) {
    const queue = providerQueue(rows, providerSong, index);
    playback.play(queue.songs, queue.start);
  }
  const links = useMediaLinks();
  const artist = catalog.data?.album?.artist ?? album.artist;
  const artistTarget =
    catalog.data?.album?.artistTarget ??
    album.artistTarget ??
    catalog.data?.tracks.find(
      (track) => track.artist === artist && track.artistTarget,
    )?.artistTarget;
  const { offline } = useBrowse();
  if (offline)
    return (
      <Screen>
        <Notice title="Connect to browse this provider" />
      </Screen>
    );
  return (
    <Screen>
      <FlatList
        onViewableItemsChanged={onViewableItemsChanged}
        data={rows}
        keyExtractor={({ track }, index) => `${track.target}:${index}`}
        ListHeaderComponent={
          <>
            <Pressable
              accessible={false}
              onLongPress={() => openActions({ providerAlbum: album })}
            >
              <CatalogHeading
                name={catalog.data?.album?.title ?? album.title}
                subtitle={
                  <MediaLabel
                    variant="caption"
                    onPress={links.artist(artist, undefined, artistTarget)}
                  >
                    {artist}
                  </MediaLabel>
                }
                artwork={catalog.data?.album?.artwork || album.artwork}
              />
            </Pressable>
            {rows.some(playable) && (
              <Button className="mx-5 my-3" onPress={() => play()}>
                Play
              </Button>
            )}
          </>
        }
        ListEmptyComponent={
          catalog.isPending ? (
            <Loading />
          ) : catalog.isError ? (
            <Notice
              title="Could not load this album"
              message={catalog.error.message}
              retry={() => {
                void catalog.refetch();
              }}
            />
          ) : (
            <Notice title="No songs available" />
          )
        }
        renderItem={({ item, index }) => (
          <ProviderRow
            {...item}
            visible={visible.has(index)}
            onPlay={() => play(index)}
          />
        )}
      />
    </Screen>
  );
}
