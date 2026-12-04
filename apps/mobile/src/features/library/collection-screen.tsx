import {
  fetchMore,
  PaginationFooter,
} from '../../components/ui/pagination-footer';
import { useSongActions } from '../playback/song-actions';
import { useMediaLinks } from './media-links';
import { useCallback, useMemo } from 'react';
import { FlatList } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import type { Album, Artist, Playlist, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { useAlbums, useArtists, usePlaylists, useSongs } from './queries';
import { EntityRow } from './entity-row';
import { TrackRow } from '../playback/track-row';
import { useSongPlayback } from './use-song-playback';
import { Button } from '../../components/ui/button';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
type Row =
  | { kind: 'song'; data: Song }
  | { kind: 'album'; data: Album }
  | { kind: 'artist'; data: Artist }
  | { kind: 'playlist'; data: Playlist };
export function CollectionScreen({
  kind,
  title,
}: RootStackParams['Collection']) {
  const links = useMediaLinks();
  const openActions = useSongActions();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library } = useServices();
  const songs = useSongs(kind === 'songs');
  const {
    play,
    isPending: preparingPlayback,
    invalidate,
  } = useSongPlayback(songs.data?.pages ?? []);
  const playSong = useCallback(
    (song: Song) => {
      if (!preparingPlayback) play(song);
    },
    [play, preparingPlayback],
  );
  const albums = useAlbums(kind === 'albums');
  const artists = useArtists(kind === 'artists');
  const playlists = usePlaylists(kind === 'playlists');
  const query =
    kind === 'songs'
      ? songs
      : kind === 'albums'
        ? albums
        : kind === 'artists'
          ? artists
          : playlists;
  const rows = useMemo<Row[]>(() => {
    switch (kind) {
      case 'songs':
        return (
          songs.data?.pages.flatMap((page) =>
            page.map((data) => ({ kind: 'song', data })),
          ) ?? []
        );
      case 'albums':
        return (
          albums.data?.pages.flatMap((page) =>
            page.map((data) => ({ kind: 'album', data })),
          ) ?? []
        );
      case 'artists':
        return artists.data?.map((data) => ({ kind: 'artist', data })) ?? [];
      case 'playlists':
        return (
          playlists.data?.map((data) => ({ kind: 'playlist', data })) ?? []
        );
    }
  }, [kind, songs.data, albums.data, artists.data, playlists.data]);
  const more =
    kind === 'songs' ? songs : kind === 'albums' ? albums : undefined;
  return (
    <Screen>
      <FlatList
        data={rows}
        windowSize={9}
        keyExtractor={(item) => item.data.id}
        onEndReached={() => fetchMore(more)}
        onEndReachedThreshold={0.25}
        refreshing={query.isRefetching}
        onRefresh={() => {
          if (kind === 'songs') invalidate();
          void query.refetch();
        }}
        ListHeaderComponent={
          <PageHeading
            title={title}
            action={
              kind === 'songs' ? (
                <Button
                  variant="secondary"
                  disabled={preparingPlayback || !rows.length}
                  onPress={() => play()}
                >
                  Shuffle
                </Button>
              ) : undefined
            }
          />
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.isError ? (
            <Notice
              title={`Could not load ${title.toLowerCase()}`}
              message={query.error.message}
              retry={() => {
                void query.refetch();
              }}
            />
          ) : (
            <Notice
              title={`No ${title.toLowerCase()} yet`}
              message="Your Navidrome collection will appear here."
            />
          )
        }
        renderItem={({ item }) => {
          switch (item.kind) {
            case 'song':
              return <TrackRow song={item.data} onPlay={playSong} />;
            case 'album':
              return (
                <EntityRow
                  title={item.data.name}
                  subtitle={item.data.artist}
                  onLongPress={() => openActions({ album: item.data })}
                  onSubtitlePress={links.libraryArtist(
                    item.data.artist,
                    item.data.artistId,
                  )}
                  artwork={library.artwork(item.data.coverArt, 160)}
                  onPress={() =>
                    navigation.navigate('Album', {
                      id: item.data.id,
                      title: item.data.name,
                    })
                  }
                />
              );
            case 'artist':
              return (
                <EntityRow
                  title={item.data.name}
                  subtitle={`${item.data.albumCount} albums`}
                  artwork={library.artwork(item.data.coverArt, 160)}
                  onPress={() =>
                    navigation.navigate('Artist', {
                      id: item.data.id,
                      title: item.data.name,
                    })
                  }
                />
              );
            case 'playlist':
              return (
                <EntityRow
                  title={item.data.name}
                  subtitle={`${item.data.songCount} songs · ${item.data.owner}`}
                  artwork={library.artwork(item.data.coverArt, 160)}
                  onPress={() =>
                    navigation.navigate('Playlist', {
                      id: item.data.id,
                      title: item.data.name,
                    })
                  }
                />
              );
          }
        }}
        ListFooterComponent={
          <>
            {query.isError &&
              !more?.isFetchNextPageError &&
              rows.length > 0 && (
                <Notice
                  title="Could not refresh this collection"
                  message={query.error.message}
                  retry={() => {
                    void query.refetch();
                  }}
                />
              )}
            <PaginationFooter
              page={more}
              errorTitle={`Could not load more ${title.toLowerCase()}`}
            />
          </>
        }
      />
    </Screen>
  );
}
