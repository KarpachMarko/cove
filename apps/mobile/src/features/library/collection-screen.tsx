import { useBrowse } from '../downloads/offline-library';
import {
  fetchMore,
  PaginationFooter,
} from '../../components/ui/pagination-footer';
import { useSongActions } from '../playback/song-actions';
import { useMediaLinks } from './media-links';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FlatList, View } from 'react-native';
import { ArrowDownUp, Check } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import type { Album, Artist, Playlist, Song } from '@cove/core';

import {
  albumPages,
  useAlbums,
  useAllSongs,
  useArtists,
  usePlaylists,
} from './queries';
import { EntityRow } from './entity-row';
import { TrackRow } from '../playback/track-row';
import { Button, IconButton } from '../../components/ui/button';
import { ActionDrawer } from '../../components/ui/action-drawer';
import { Pressable } from '../../components/ui/pressable';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import {
  usePlaybackActions,
  usePlaybackBusy,
} from '../playback/playback-provider';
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

const sortOptions = {
  songs: [
    ['name', 'Title A–Z'],
    ['reverse', 'Title Z–A'],
    ['artist', 'Artist A–Z'],
    ['album', 'Album A–Z'],
    ['recent', 'Recently added'],
    ['default', 'Library order'],
  ],
  albums: [
    ['name', 'Album A–Z'],
    ['artist', 'Artist A–Z'],
    ['default', 'Recently added'],
  ],
  artists: [
    ['name', 'Name A–Z'],
    ['reverse', 'Name Z–A'],
    ['count', 'Most albums'],
    ['default', 'Library order'],
  ],
  playlists: [
    ['name', 'Name A–Z'],
    ['reverse', 'Name Z–A'],
    ['count', 'Most songs'],
    ['default', 'Library order'],
  ],
} as const;
type Sort = (typeof sortOptions)[keyof typeof sortOptions][number][0];
const alphabet = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});
const byName = (a: { name: string }, b: { name: string }) =>
  alphabet.compare(a.name, b.name);
const byTitle = (a: Song, b: Song) => alphabet.compare(a.title, b.title);
const albumOrders = {
  name: 'alphabeticalByName',
  artist: 'alphabeticalByArtist',
  default: 'newest',
} as const;

const noSongs: Song[] = [];

function songsByNewest(songs: Song[]) {
  return songs
    .map((song) => {
      const time = Date.parse(song.created ?? '');
      return { song, time: Number.isFinite(time) ? time : -Infinity };
    })
    .sort((a, b) => b.time - a.time || byTitle(a.song, b.song))
    .map(({ song }) => song);
}

function songOrders(songs: Song[]) {
  const cached = new Map<Sort, { songs: Song[]; rows: Row[] }>();
  return (sort: Sort) => {
    const existing = cached.get(sort);
    if (existing) return existing;
    const ordered =
      sort === 'default'
        ? songs
        : sort === 'recent'
          ? songsByNewest(songs)
          : [...songs].sort((a, b) => {
              if (sort === 'reverse') return byTitle(b, a);
              if (sort === 'artist')
                return alphabet.compare(a.artist, b.artist) || byTitle(a, b);
              if (sort === 'album')
                return (
                  alphabet.compare(a.album, b.album) ||
                  (a.discNumber ?? 0) - (b.discNumber ?? 0) ||
                  (a.track ?? 0) - (b.track ?? 0) ||
                  byTitle(a, b)
                );
              return byTitle(a, b);
            });
    const result = {
      songs: ordered,
      rows: ordered.map((data) => ({ kind: 'song' as const, data })),
    };
    cached.set(sort, result);
    return result;
  };
}

export function CollectionScreen({
  kind,
  title,
}: RootStackParams['Collection']) {
  return <Collection key={kind} kind={kind} title={title} />;
}

function Collection({ kind, title }: RootStackParams['Collection']) {
  const [sort, setSort] = useState<Sort>('name');
  const [sorting, setSorting] = useState(false);
  const list = useRef<FlatList<Row>>(null);
  const links = useMediaLinks();
  const openActions = useSongActions();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library, offline } = useBrowse();
  const cache = useQueryClient();
  const allSongs = useAllSongs(kind === 'songs');
  const { play: playQueue } = usePlaybackActions();
  const preparingPlayback = usePlaybackBusy();
  const orderSongs = useMemo(
    () => songOrders(allSongs.data ?? noSongs),
    [allSongs.data],
  );
  const orderedSongs = orderSongs(sort);
  const playSong = useCallback(
    (_song: Song, index: number) => {
      if (!preparingPlayback) playQueue(orderedSongs.songs, index);
    },
    [orderedSongs, playQueue, preparingPlayback],
  );
  const albumOrder =
    albumOrders[sort === 'name' || sort === 'artist' ? sort : 'default'];
  const albums = useAlbums(kind === 'albums', albumOrder);
  const artists = useArtists(kind === 'artists');
  const playlists = usePlaylists(kind === 'playlists');
  const query =
    kind === 'songs'
      ? allSongs
      : kind === 'albums'
        ? albums
        : kind === 'artists'
          ? artists
          : playlists;
  const rows = useMemo<Row[]>(() => {
    switch (kind) {
      case 'songs':
        return orderedSongs.rows;
      case 'albums':
        return (
          albums.data?.pages.flatMap((page) =>
            page.map((data) => ({ kind: 'album', data })),
          ) ?? []
        );
      case 'artists': {
        const items = artists.data ?? [];
        return (
          sort === 'default'
            ? items
            : [...items].sort((a, b) =>
                sort === 'count'
                  ? b.albumCount - a.albumCount || byName(a, b)
                  : sort === 'reverse'
                    ? byName(b, a)
                    : byName(a, b),
              )
        ).map((data) => ({ kind: 'artist', data }));
      }
      case 'playlists': {
        const items = playlists.data ?? [];
        return (
          sort === 'default'
            ? items
            : [...items].sort((a, b) =>
                sort === 'count'
                  ? b.songCount - a.songCount || byName(a, b)
                  : sort === 'reverse'
                    ? byName(b, a)
                    : byName(a, b),
              )
        ).map((data) => ({ kind: 'playlist', data }));
      }
    }
  }, [kind, sort, orderedSongs, albums.data, artists.data, playlists.data]);
  const more = kind === 'albums' ? albums : undefined;
  const closeSorting = useCallback(() => setSorting(false), []);
  function openSorting() {
    setSorting(true);
    if (!offline && kind === 'albums') {
      for (const order of Object.values(albumOrders)) {
        const options = albumPages(library, order);
        if (order !== albumOrder && !cache.getQueryData(options.queryKey))
          void cache.prefetchInfiniteQuery(options);
      }
    }
  }
  return (
    <Screen>
      <FlatList
        ref={list}
        data={rows}
        windowSize={9}
        keyExtractor={(item) => item.data.id}
        onEndReached={() => fetchMore(more)}
        onEndReachedThreshold={0.25}
        refreshing={query.isRefetching}
        onRefresh={() => {
          void query.refetch();
        }}
        ListHeaderComponent={
          <PageHeading
            title={title}
            action={
              <View className="flex-row items-center gap-1">
                {kind === 'songs' && (
                  <Button
                    variant="secondary"
                    disabled={preparingPlayback || !rows.length}
                    onPress={() => playQueue(orderedSongs.songs, 0, true)}
                  >
                    Shuffle
                  </Button>
                )}
                <IconButton
                  icon={ArrowDownUp}
                  label={`Sort ${title.toLowerCase()}`}
                  onPress={openSorting}
                />
              </View>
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
              message={
                offline
                  ? 'Connect to browse your full library.'
                  : 'Your Navidrome collection will appear here.'
              }
            />
          )
        }
        renderItem={({ item, index }) => {
          switch (item.kind) {
            case 'song':
              return (
                <TrackRow
                  song={item.data}
                  playbackIndex={index}
                  onPlay={playSong}
                />
              );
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
                  onLongPress={
                    offline
                      ? undefined
                      : () => openActions({ artist: item.data })
                  }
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
      <ActionDrawer
        visible={sorting}
        label="sort options"
        onClose={closeSorting}
      >
        {(close) => (
          <View>
            <Text variant="heading">Sort by</Text>
            {sortOptions[kind].map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: sort === value }}
                className="min-h-12 flex-row items-center justify-between"
                onPress={() =>
                  close(() => {
                    if (value === sort) return;
                    list.current?.scrollToOffset({
                      offset: 0,
                      animated: false,
                    });
                    setSort(value);
                  })
                }
              >
                <Text>{label}</Text>
                {sort === value && <Check size={20} color={colors.primary} />}
              </Pressable>
            ))}
          </View>
        )}
      </ActionDrawer>
    </Screen>
  );
}
