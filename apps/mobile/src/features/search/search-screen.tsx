import { useSongActions } from '../playback/song-actions';
import { useMediaLinks } from '../library/media-links';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  FlatList,
  TextInput,
  View,
} from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { useForm } from '@tanstack/react-form';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { z } from 'zod';
import { libraryMatch, PAGE_SIZE } from '@cove/core';
import type {
  Album,
  Artist,
  ProviderAlbum,
  ProviderArtist,
  ProviderTrack,
  Song,
} from '@cove/core';
import type { RootStackParams } from '../../app/navigation-types';
import { useServices } from '../../app/session';
import { Button } from '../../components/ui/button';
import { Search, X } from 'lucide-react-native';
import { colors } from '../../theme/tokens';
import { fieldError } from '../../components/ui/input';
import { Text } from '../../components/ui/text';
import { Notice, PageHeading, Screen } from '../../components/ui/screen';
import { EntityRow } from '../library/entity-row';
import { TrackRow } from '../playback/track-row';
import { usePlaybackActions } from '../playback/playback-provider';
import { ProviderRow } from './provider-row';
import { providerLabels } from './provider-labels';
import { rankSearchResults } from './search-ranking';
type Row =
  | { kind: 'song'; data: Song }
  | { kind: 'album'; data: Album }
  | { kind: 'artist'; data: Artist }
  | { kind: 'provider'; data: ProviderTrack; match?: Song }
  | { kind: 'provider-album'; data: ProviderAlbum }
  | { kind: 'provider-artist'; data: ProviderArtist; source: string };
function rowKey(row: Row) {
  return `${row.kind}:${'target' in row.data ? row.data.target : row.data.id}`;
}

const scopes = [
  { value: 'all', label: 'All' },
  { value: 'library', label: 'Your library' },
  { value: 'providers', label: 'Providers' },
] as const;
type SearchScope = (typeof scopes)[number]['value'];

const schema = z.object({
  query: z
    .string()
    .trim()
    .min(1, 'Enter a song, artist, or album.')
    .max(500, 'Keep your search under 500 characters.'),
});
export function SearchScreen() {
  const links = useMediaLinks();
  const openActions = useSongActions();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library, providers, providerKey } = useServices();
  const playback = usePlaybackActions();
  const [query, setQuery] = useState('');
  const [touchedRows, setTouchedRows] = useState<Row[]>();
  const [scope, setScope] = useState<SearchScope>('all');
  const form = useForm({
    defaultValues: { query: '' },
    validators: { onSubmit: schema },
    onSubmit: ({ value }) => {
      Keyboard.dismiss();
      setQuery(value.query.trim());
    },
  });
  // Keep library matching available in provider scope so known library recordings are deduplicated.
  const local = useInfiniteQuery({
    queryKey: ['library', 'search', query],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      library.search(query, pageParam, signal),
    getNextPageParam: (last, pages) =>
      last.song.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    enabled: Boolean(query),
  });
  const deezer = useQuery({
    queryKey: ['providers', providerKey, 'search', 'deezer', query],
    queryFn: ({ signal }) => providers!.search(query, 'deezer', signal),
    enabled: Boolean(query && providers && scope !== 'library'),
  });
  const lossless = useQuery({
    queryKey: ['providers', providerKey, 'search', 'lossless', query],
    queryFn: ({ signal }) => providers!.search(query, 'lossless', signal),
    enabled: Boolean(query && providers && scope !== 'library'),
  });
  const hitmo = useQuery({
    queryKey: ['providers', providerKey, 'search', 'hitmo', query],
    queryFn: ({ signal }) => providers!.search(query, 'hitmo', signal),
    enabled: Boolean(query && providers && scope !== 'library'),
  });
  const songs = useMemo(
    () => local.data?.pages.flatMap((page) => page.song) ?? [],
    [local.data],
  );
  const first = local.data?.pages[0];
  const libraryRows = useMemo<Row[]>(
    () => [
      ...songs.map((data) => ({ kind: 'song' as const, data })),
      ...(first?.album ?? []).map((data) => ({ kind: 'album' as const, data })),
      ...(first?.artist ?? []).map((data) => ({
        kind: 'artist' as const,
        data,
      })),
    ],
    [first, songs],
  );
  type Catalog = typeof deezer.data;
  const providerRows = useMemo(() => {
    function mapCatalog(catalog: Catalog, source: string): Row[] {
      return [
        ...(catalog?.artists ?? []).map((data) => ({
          kind: 'provider-artist' as const,
          data,
          source,
        })),
        ...(catalog?.albums ?? []).map((data) => ({
          kind: 'provider-album' as const,
          data,
        })),
        ...(catalog?.tracks ?? []).flatMap((data): Row[] => {
          const match = libraryMatch(data, songs);
          return scope === 'providers' || !match
            ? [{ kind: 'provider', data, match }]
            : [];
        }),
      ];
    }
    return [
      ...mapCatalog(deezer.data, providerLabels.deezer),
      ...mapCatalog(lossless.data, providerLabels.lossless),
      ...mapCatalog(hitmo.data, providerLabels.hitmo),
    ];
  }, [deezer.data, lossless.data, hitmo.data, scope, songs]);
  const rankedRows = useMemo(() => {
    const seen = new Set<string>();
    return rankSearchResults(
      query,
      [
        ...(scope === 'providers' ? [] : libraryRows),
        ...(scope === 'library' ? [] : providerRows),
      ].filter((row) => {
        const key = rowKey(row);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      ({ data }) => ('title' in data ? data : { ...data, title: data.name }),
    );
  }, [query, scope, libraryRows, providerRows]);
  const rows = touchedRows ?? rankedRows;
  const rankedSongs = useMemo(
    () => rows.flatMap((row) => (row.kind === 'song' ? [row.data] : [])),
    [rows],
  );
  const songIndexes = useMemo(
    () => new Map(rankedSongs.map((song, index) => [song.id, index])),
    [rankedSongs],
  );
  const playSong = useCallback(
    (_: Song, index: number) => playback.play(rankedSongs, index),
    [playback, rankedSongs],
  );
  const showLibrary = Boolean(query && scope !== 'providers');
  const showProviders = Boolean(query && providers && scope !== 'library');
  const sources = [
    ...(showLibrary ? [{ name: 'Your library', result: local }] : []),
    ...(showProviders
      ? [
          { name: providerLabels.deezer, result: deezer },
          { name: providerLabels.lossless, result: lossless },
          { name: providerLabels.hitmo, result: hitmo },
        ]
      : []),
  ];
  const loading = sources.some(({ result }) => result.isFetching);
  const hasResults = sources.some(({ result }) => result.isSuccess);
  return (
    <Screen>
      <FlatList<Row>
        data={rows}
        windowSize={9}
        keyExtractor={rowKey}
        keyboardShouldPersistTaps="always"
        onTouchStart={() =>
          setTouchedRows((previous) => previous ?? rankedRows)
        }
        onTouchEnd={() => setTouchedRows(undefined)}
        onTouchCancel={() => setTouchedRows(undefined)}
        ListHeaderComponent={
          <>
            <PageHeading title="Search" />
            <View className="gap-3 px-5 pb-3">
              <form.Field name="query">
                {(field) => (
                  <View className="gap-1">
                    <View className="min-h-12 flex-row items-center gap-2 rounded-xl bg-secondary px-3">
                      <View className="h-5 w-5 items-center justify-center">
                        {loading ? (
                          <ActivityIndicator
                            size="small"
                            color={colors.muted}
                            accessibilityLabel="Searching"
                          />
                        ) : (
                          <Search size={20} color={colors.muted} />
                        )}
                      </View>
                      <TextInput
                        className="min-h-12 flex-1 text-base text-foreground"
                        accessibilityLabel="Songs, artists, albums"
                        placeholder="Songs, artists, albums"
                        placeholderTextColor={colors.muted}
                        returnKeyType="search"
                        autoCorrect={false}
                        value={field.state.value}
                        onChangeText={field.handleChange}
                        onBlur={field.handleBlur}
                        onSubmitEditing={() => {
                          void form.handleSubmit();
                        }}
                      />
                      {field.state.value.length > 0 && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Clear search"
                          className="min-h-12 min-w-10 items-center justify-center"
                          onPress={() => {
                            form.reset();
                            setQuery('');
                          }}
                        >
                          <X size={19} color={colors.muted} />
                        </Pressable>
                      )}
                      {field.state.value.trim() !== query &&
                        field.state.value.trim().length > 0 && (
                          <Pressable
                            accessibilityRole="button"
                            className="min-h-12 justify-center"
                            onPress={() => {
                              void form.handleSubmit();
                            }}
                          >
                            <Text className="font-semibold text-primary">
                              Search
                            </Text>
                          </Pressable>
                        )}
                    </View>
                    {fieldError(field.state.meta.errors) && (
                      <Text
                        accessibilityRole="alert"
                        className="text-sm text-primary"
                      >
                        {fieldError(field.state.meta.errors)}
                      </Text>
                    )}
                  </View>
                )}
              </form.Field>
              <View
                accessibilityRole="tablist"
                accessibilityLabel="Search scope"
                className="flex-row rounded-xl bg-secondary p-1"
              >
                {scopes.map(({ value, label }) => (
                  <Pressable
                    key={value}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: scope === value }}
                    onPress={() => setScope(value)}
                    className={`min-h-12 flex-1 items-center justify-center rounded-lg px-1 py-2 ${scope === value ? 'bg-surface shadow-sm' : ''}`}
                  >
                    <Text
                      variant="caption"
                      className={
                        scope === value
                          ? 'font-semibold text-primary'
                          : 'text-foreground'
                      }
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        }
        ListEmptyComponent={
          !loading && hasResults ? <Notice title="No matches" /> : undefined
        }
        renderItem={({ item }) => {
          switch (item.kind) {
            case 'song':
              return (
                <TrackRow
                  song={item.data}
                  onPlay={playSong}
                  playbackIndex={songIndexes.get(item.data.id)}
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
                  title={item.data.name}
                  subtitle="Artist"
                  onPress={() =>
                    navigation.navigate('Artist', {
                      id: item.data.id,
                      title: item.data.name,
                    })
                  }
                />
              );
            case 'provider-artist':
              return (
                <EntityRow
                  title={item.data.name}
                  subtitle={`Artist · ${item.source}`}
                  artwork={item.data.artwork}
                  onPress={() =>
                    navigation.navigate('ProviderArtist', { artist: item.data })
                  }
                />
              );
            case 'provider-album':
              return (
                <EntityRow
                  title={item.data.title}
                  subtitle={item.data.artist}
                  subtitleDetail={`Album · ${providerLabels[item.data.provider]}`}
                  onSubtitlePress={links.artist(
                    item.data.artist,
                    undefined,
                    item.data.artistTarget,
                  )}
                  artwork={item.data.artwork}
                  onPress={() =>
                    navigation.navigate('ProviderAlbum', { album: item.data })
                  }
                />
              );
            case 'provider':
              return <ProviderRow track={item.data} match={item.match} />;
          }
        }}
        ListFooterComponent={
          <>
            {query && !providers && scope !== 'library' && (
              <Notice
                title="Connect ZenSync for provider search"
                message="Add a server and API key in Connections."
              />
            )}
            {query && scope === 'providers' && local.isError && (
              <Notice
                title="Library matching is unavailable"
                message="Provider results are shown, but Cove cannot check them against your library right now."
              />
            )}
            {sources.map(({ name, result }) =>
              result.error &&
              !(
                'isFetchNextPageError' in result && result.isFetchNextPageError
              ) ? (
                <Notice
                  key={name}
                  title={`${name} search unavailable`}
                  message={result.error.message}
                  retry={() => {
                    void result.refetch();
                  }}
                />
              ) : null,
            )}
            {showProviders &&
              [
                ...new Set([
                  ...(deezer.data?.warnings ?? []),
                  ...(lossless.data?.warnings ?? []),
                  ...(hitmo.data?.warnings ?? []),
                ]),
              ].map((message) => (
                <View key={message} className="px-5">
                  <Text variant="caption">{message}</Text>
                </View>
              ))}
            {showLibrary && local.hasNextPage && (
              <View>
                {local.isFetchNextPageError && (
                  <Notice
                    title="Could not load more library matches"
                    message={local.error.message}
                  />
                )}
                <Button
                  variant="ghost"
                  loading={local.isFetchingNextPage}
                  onPress={() => {
                    void local.fetchNextPage();
                  }}
                >
                  Load more library matches
                </Button>
              </View>
            )}
          </>
        }
      />
    </Screen>
  );
}
