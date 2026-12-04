import { SectionList, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { useServices } from '../../app/session';
import { CatalogHeading } from '../../components/ui/catalog-heading';
import { Text } from '../../components/ui/text';
import { artistReleaseSections } from './artist-releases';
import { EntityRow } from './entity-row';
import { Loading, Notice, Screen } from '../../components/ui/screen';
export function ArtistScreen({ id }: { id: string }) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { library } = useServices();
  const query = useQuery({
    queryKey: ['library', 'artist', id],
    queryFn: ({ signal }) => library.artist(id, signal),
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
        )}
        stickySectionHeadersEnabled={false}
        keyExtractor={(album) => album.id}
        ListHeaderComponent={
          <CatalogHeading
            name={query.data.name}
            subtitle="Artist · Your library"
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
