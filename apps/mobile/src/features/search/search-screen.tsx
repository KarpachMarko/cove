import { useCallback, useMemo, useState } from 'react';
import {
  Keyboard,
  Pressable,
  SectionList,
  TextInput,
  View,
} from 'react-native';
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
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
import { EntityRow } from '../library/entity-row';
import { TrackRow } from '../playback/track-row';
import { usePlaybackActions } from '../playback/playback-provider';
import { ProviderRow } from './provider-row';
type Row =
  | { kind: 'song'; data: Song }
  | { kind: 'album'; data: Album }
  | { kind: 'artist'; data: Artist }
  | { kind: 'provider'; data: ProviderTrack; match?: Song }
  | { kind: 'provider-album'; data: ProviderAlbum }
  | { kind: 'provider-artist'; data: ProviderArtist };
type Section = {
  title: string;
  data: Row[];
  loading: boolean;
  error: Error | null;
  retry: () => void;
  messages?: string[];
  enabled: boolean;
};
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
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library, providers, providerKey } = useServices();
  const playback = usePlaybackActions();
  const [query, setQuery] = useState('');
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
    function mapCatalog(catalog: Catalog): Row[] {
      return [
        ...(catalog?.artists ?? []).map((data) => ({
          kind: 'provider-artist' as const,
          data,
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
    return [mapCatalog(deezer.data), mapCatalog(lossless.data)];
  }, [deezer.data, lossless.data, scope, songs]);
  const playSong = useCallback(
    (_: Song, index: number) => playback.play(songs, index),
    [playback, songs],
  );
  const sections: Section[] = [
    {
      title: 'Your library',
      data: libraryRows,
      loading: local.isPending,
      error: local.error,
      retry: () => {
        void local.refetch();
      },
      enabled: Boolean(query && scope !== 'providers'),
    },
    ...[
      { title: 'Deezer', result: deezer },
      { title: 'lossless.am', result: lossless },
    ].map(({ title, result }, index): Section => ({
      title: `ZenSync · ${title}`,
      data: providerRows[index] ?? [],
      loading: result.isPending,
      error: result.error,
      retry: () => {
        void result.refetch();
      },
      messages: result.data?.warnings,
      enabled: Boolean(query && providers && scope !== 'library'),
    })),
  ].filter((section) => section.enabled);
  return (
    <Screen>
      <SectionList<Row, Section>
        sections={sections}
        windowSize={9}
        stickySectionHeadersEnabled={false}
        keyExtractor={(row) =>
          'target' in row.data ? row.data.target : `${row.kind}:${row.data.id}`
        }
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <>
            <PageHeading title="Search" />
            <View className="gap-3 px-5 pb-3">
              <form.Field name="query">
                {(field) => (
                  <View className="gap-1">
                    <View className="min-h-12 flex-row items-center gap-2 rounded-xl bg-secondary px-3">
                      <Search size={20} color={colors.muted} />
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
                    className={`min-h-12 flex-1 items-center justify-center rounded-lg px-1 py-2 ${scope === value ? 'bg-surface shadow-sm' : 'active:opacity-70'}`}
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
          </>
        }
        renderSectionHeader={({ section }) => (
          <View className="gap-2 pb-2 pt-3">
            <View className="px-5">
              <Text accessibilityRole="header" variant="heading">
                {section.title}
              </Text>
            </View>
            {section.loading ? (
              <Loading />
            ) : section.error ? (
              <Notice
                title="Search unavailable"
                message={section.error.message}
                retry={section.retry}
              />
            ) : !section.data.length ? (
              <Notice
                title={
                  section.title === 'Your library'
                    ? 'No library matches'
                    : 'No additional matches'
                }
              />
            ) : null}
            {section.messages?.map((message) => (
              <View key={message} className="px-5">
                <Text variant="caption">{message}</Text>
              </View>
            ))}
          </View>
        )}
        renderItem={({ item, index }) => {
          switch (item.kind) {
            case 'song':
              return (
                <TrackRow
                  song={item.data}
                  onPlay={playSong}
                  playbackIndex={index}
                />
              );
            case 'album':
              return (
                <EntityRow
                  title={item.data.name}
                  subtitle={item.data.artist}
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
                  subtitle="Artist"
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
                  subtitle={`Album · ${item.data.artist}`}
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
        renderSectionFooter={({ section }) =>
          section.title === 'Your library' && local.hasNextPage ? (
            <Button
              variant="ghost"
              loading={local.isFetchingNextPage}
              onPress={() => {
                void local.fetchNextPage();
              }}
            >
              Load more library matches
            </Button>
          ) : null
        }
      />
    </Screen>
  );
}
