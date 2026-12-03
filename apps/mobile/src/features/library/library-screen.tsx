import { FlatList, Pressable, View } from 'react-native';
import {
  ChevronRight,
  CircleUserRound,
  Disc3,
  ListMusic,
  Mic2,
  Music2,
} from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { useServices } from '../../app/session';
import { useAlbums } from './queries';
import { Artwork } from '../../components/ui/artwork';
import { Text } from '../../components/ui/text';
import { IconButton } from '../../components/ui/button';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
import { colors } from '../../theme/tokens';

const collections = [
  { kind: 'playlists', title: 'Playlists', icon: ListMusic },
  { kind: 'artists', title: 'Artists', icon: Mic2 },
  { kind: 'albums', title: 'Albums', icon: Disc3 },
  { kind: 'songs', title: 'Songs', icon: Music2 },
] as const;

export function LibraryScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const albums = useAlbums();
  const { library } = useServices();
  const recent = albums.data?.pages[0]?.slice(0, 12) ?? [];
  return (
    <Screen>
      <FlatList
        data={recent}
        numColumns={2}
        keyExtractor={(album) => album.id}
        columnWrapperStyle={{ columnGap: 14, paddingHorizontal: 20 }}
        refreshing={albums.isRefetching}
        onRefresh={() => {
          void albums.refetch();
        }}
        ListHeaderComponent={
          <>
            <PageHeading
              title="Library"
              action={
                <IconButton
                  icon={CircleUserRound}
                  label="Settings"
                  onPress={() => navigation.navigate('Connections')}
                />
              }
            />
            <View className="px-5">
              {collections.map(({ kind, title, icon: Icon }) => (
                <Pressable
                  key={kind}
                  onPress={() =>
                    navigation.navigate('Collection', { kind, title })
                  }
                  accessibilityRole="button"
                  className="min-h-14 flex-row items-center gap-4 border-b border-line py-2 active:bg-secondary"
                >
                  <Icon size={25} color={colors.primary} />
                  <Text className="flex-1 text-xl">{title}</Text>
                  <ChevronRight color={colors.muted} size={19} />
                </Pressable>
              ))}
            </View>
            <View className="flex-row items-center justify-between px-5 pb-2 pt-4">
              <Text variant="heading" accessibilityRole="header">
                Recently added
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="See all recently added albums"
                onPress={() =>
                  navigation.navigate('Collection', {
                    kind: 'albums',
                    title: 'Albums',
                  })
                }
                className="min-h-12 justify-center pl-3"
              >
                <Text className="text-primary">See all</Text>
              </Pressable>
            </View>
          </>
        }
        ListEmptyComponent={
          albums.isPending ? (
            <Loading />
          ) : albums.isError ? (
            <Notice
              title="Could not load albums"
              message={albums.error.message}
              retry={() => {
                void albums.refetch();
              }}
            />
          ) : (
            <Notice title="No albums yet" />
          )
        }
        renderItem={({ item }) => (
          <View className="w-1/2 shrink pb-5">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${item.name} by ${item.artist}`}
              onPress={() =>
                navigation.navigate('Album', { id: item.id, title: item.name })
              }
              className="gap-1 active:opacity-75"
            >
              <Artwork uri={library.artwork(item.coverArt, 480)} size="large" />
              <Text variant="label" numberOfLines={1}>
                {item.name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {item.artist}
              </Text>
            </Pressable>
          </View>
        )}
      />
    </Screen>
  );
}
