import { useEffect, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { useQuery } from '@tanstack/react-query';
import { Field } from '../../components/ui/input';
import { useServices } from '../../app/session';
import { FlatList, View } from 'react-native';
import { Check, Plus } from 'lucide-react-native';
import { useAlbums, useArtists, usePlaylists } from '../library/queries';
import { IconButton, Button } from '../../components/ui/button';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { downloadSourceKey, type DownloadSource } from './download-preferences';
import { useDownloadPreferences } from './use-download-preferences';

export function DownloadSourcePicker({
  kind,
}: {
  kind: DownloadSource['kind'];
}) {
  const { library } = useServices();
  const [filter, setFilter] = useState('');
  const form = useForm({
    defaultValues: { search: '' },
  });
  const search = useStore(form.store, (state) => state.values.search.trim());
  useEffect(() => {
    const timeout = setTimeout(() => setFilter(search), 300);
    return () => clearTimeout(timeout);
  }, [search]);
  const searchingAlbums = kind === 'album' && Boolean(filter);
  const albumSearch = useQuery({
    queryKey: ['library', 'automatic-download-album-search', filter],
    enabled: searchingAlbums,
    queryFn: async ({ signal }) =>
      (await library.search(filter, 0, signal)).album,
  });
  const albums = useAlbums(kind === 'album' && !searchingAlbums);
  const artists = useArtists(kind === 'artist');
  const playlists = usePlaylists(kind === 'playlist');
  const { settings, save } = useDownloadPreferences();
  const query = searchingAlbums
    ? albumSearch
    : kind === 'album'
      ? albums
      : kind === 'artist'
        ? artists
        : playlists;
  const items =
    kind === 'album'
      ? searchingAlbums
        ? albumSearch.data
        : albums.data?.pages.flat()
      : (kind === 'artist' ? artists.data : playlists.data)?.filter((item) =>
          item.name.toLowerCase().includes(filter.toLowerCase()),
        );
  const preferences = settings.data;
  const plural = kind === 'artist' ? 'artists' : `${kind}s`;
  return (
    <Screen>
      <FlatList<Pick<DownloadSource, 'id' | 'name'> & { artist?: string }>
        data={items ?? []}
        keyboardShouldPersistTaps="handled"
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <>
            <PageHeading title={`Choose ${plural}`} />
            <View className="gap-2 px-5 pb-3">
              <form.Field name="search">
                {(field) => (
                  <Field
                    label={`Search ${plural}`}
                    value={field.state.value}
                    onChangeText={field.handleChange}
                    maxLength={200}
                  />
                )}
              </form.Field>
            </View>
            {save.isError && <Notice title="Could not save selection" />}
            {settings.isError && (
              <Notice
                title="Could not load selections"
                retry={() => {
                  void settings.refetch();
                }}
              />
            )}
          </>
        }
        ListEmptyComponent={
          query.isPending ? (
            <Loading />
          ) : query.isError ? (
            <Notice
              title={`Could not load ${plural}`}
              retry={() => {
                void query.refetch();
              }}
            />
          ) : (
            <Notice title={`No ${plural} found`} />
          )
        }
        renderItem={({ item }) => {
          const source = { kind, id: item.id, name: item.name };
          const key = downloadSourceKey(source);
          const selected = preferences?.sources.some(
            (entry) => downloadSourceKey(entry) === key,
          );
          return (
            <View className="min-h-14 flex-row items-center gap-2 border-b border-line px-5">
              <View className="flex-1">
                <Text>{item.name}</Text>
                {!!item.artist && <Text variant="caption">{item.artist}</Text>}
              </View>
              <IconButton
                icon={selected ? Check : Plus}
                label={
                  selected
                    ? `Remove ${item.name} from automatic downloads`
                    : `Automatically download ${item.name}`
                }
                disabled={!preferences || preferences.all || save.isPending}
                accessibilityState={{ selected: Boolean(selected) }}
                onPress={() => {
                  if (!preferences) return;
                  save.mutate({
                    ...preferences,
                    sources: selected
                      ? preferences.sources.filter(
                          (entry) => downloadSourceKey(entry) !== key,
                        )
                      : [...preferences.sources, source],
                  });
                }}
              />
            </View>
          );
        }}
        ListFooterComponent={
          kind === 'album' && !searchingAlbums && albums.hasNextPage ? (
            <View className="px-5 py-3">
              <Button
                variant="secondary"
                loading={albums.isFetchingNextPage}
                onPress={() => {
                  void albums.fetchNextPage();
                }}
              >
                Load more albums
              </Button>
            </View>
          ) : undefined
        }
      />
    </Screen>
  );
}
