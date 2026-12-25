import { useBrowse } from '../downloads/offline-library';
import { MoreHorizontal } from 'lucide-react-native';
import { IconButton } from '../../components/ui/button';
import { useSongActions } from '../playback/song-actions';
import { SectionList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';

import { CatalogHeading } from '../../components/ui/catalog-heading';
import { Text } from '../../components/ui/text';
import { artistReleaseSections } from './artist-releases';
import { EntityRow } from './entity-row';
import { Loading, Notice, Screen } from '../../components/ui/screen';
export function ArtistScreen({ id, title }: { id?: string; title: string }) {
  const openActions = useSongActions();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library, browse, prefix, options, offline } = useBrowse();
  const query = useQuery({
    ...options,
    queryKey: [...prefix, 'artist', id ?? ['name', title]],
    queryFn: async ({ signal }) => {
      if (id) return browse.artist(id, signal);
      const { artist } = await browse.search(title, 0, signal);
      const exact = artist.filter(
        (item) => item.name.toLowerCase() === title.toLowerCase(),
      );
      if (exact.length !== 1)
        throw new Error(`Could not find a unique artist named ${title}.`);
      return browse.artist(exact[0]!.id, signal);
    },
  });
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
          title="Could not load this artist"
          message={query.error.message}
          retry={() => {
            void query.refetch();
          }}
        />
      </Screen>
    );
  return (
    <Screen>
      <SectionList
        sections={artistReleaseSections(
          query.data.album,
          (album) => album.releaseTypes ?? [],
          (album) => album.releaseDate ?? album.year,
        )}
        stickySectionHeadersEnabled={false}
        keyExtractor={(album) => album.id}
        ListHeaderComponent={
          <CatalogHeading
            name={query.data.name}
            subtitle="Artist · Your library"
            action={
              !offline && (
                <IconButton
                  icon={MoreHorizontal}
                  label={`Actions for ${query.data.name}`}
                  onPress={() => openActions({ artist: query.data })}
                />
              )
            }
            artwork={library.artwork(
              query.data.coverArt ?? query.data.album[0]?.coverArt,
              800,
            )}
          />
        }
        renderSectionHeader={({ section }) => (
          <View className="px-5 pb-2 pt-6">
            <Text accessibilityRole="header" variant="heading">
              {section.title}
            </Text>
          </View>
        )}
        ListEmptyComponent={<Notice title="No albums, singles, or EPs found" />}
        renderItem={({ item }) => (
          <EntityRow
            title={item.name}
            onLongPress={() => openActions({ album: item })}
            subtitle={`${item.songCount} songs`}
            artwork={library.artwork(item.coverArt, 160)}
            onPress={() =>
              navigation.navigate('Album', { id: item.id, title: item.name })
            }
          />
        )}
      />
    </Screen>
  );
}
