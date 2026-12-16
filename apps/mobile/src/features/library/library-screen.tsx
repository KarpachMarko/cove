import { useSongActions } from '../playback/song-actions';
import { MediaLabel, useMediaLinks } from './media-links';
import {
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import {
  Download,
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
import { useBrowse } from '../downloads/offline-library';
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
  const links = useMediaLinks();
  const openActions = useSongActions();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const albums = useAlbums();
  const { width } = useWindowDimensions();
  const columns = Math.max(2, Math.floor((width - 26) / 160));
  const { library, offline } = useBrowse();
  const recent = albums.data?.pages[0]?.slice(0, 12) ?? [];
  return (
    <Screen>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={albums.isRefetching}
            onRefresh={() => {
              void albums.refetch();
            }}
          />
        }
      >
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
          <Pressable
            accessibilityRole="button"
            onPress={() => navigation.navigate('Downloaded')}
            className="min-h-14 flex-row items-center gap-4 border-b border-line py-2"
          >
            <Download size={25} color={colors.primary} />
            <Text className="flex-1 text-xl">Downloaded</Text>
            <ChevronRight color={colors.muted} size={19} />
          </Pressable>
          {collections.map(({ kind, title, icon: Icon }) => (
            <Pressable
              key={kind}
              onPress={() => navigation.navigate('Collection', { kind, title })}
              accessibilityRole="button"
              className="min-h-14 flex-row items-center gap-4 border-b border-line py-2"
            >
              <Icon size={25} color={colors.primary} />
              <Text className="flex-1 text-xl">{title}</Text>
              <ChevronRight color={colors.muted} size={19} />
            </Pressable>
          ))}
        </View>
        <View className="flex-row items-center justify-between px-5 pb-2 pt-4">
          <Text variant="heading" accessibilityRole="header">
            {offline ? 'Downloaded albums' : 'Recently added'}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="See all albums"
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
        {recent.length === 0 ? (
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
            <Notice
              title={offline ? 'No downloaded albums' : 'No albums yet'}
            />
          )
        ) : (
          <View className="flex-row flex-wrap px-[13px]">
            {recent.map((item) => (
              <View
                key={item.id}
                className="px-[7px] pb-5"
                style={{ width: `${100 / columns}%` }}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${item.name} by ${item.artist}`}
                  onLongPress={() => openActions({ album: item })}
                  accessibilityActions={[
                    { name: 'longpress', label: 'Album actions' },
                  ]}
                  onAccessibilityAction={({ nativeEvent }) => {
                    if (nativeEvent.actionName === 'longpress')
                      openActions({ album: item });
                  }}
                  onPress={() =>
                    navigation.navigate('Album', {
                      id: item.id,
                      title: item.name,
                    })
                  }
                  className="gap-1"
                >
                  <Artwork
                    uri={library.artwork(item.coverArt, 480)}
                    size="large"
                  />
                  <Text variant="label" numberOfLines={1}>
                    {item.name}
                  </Text>
                </Pressable>
                <MediaLabel
                  variant="caption"
                  numberOfLines={1}
                  onPress={links.libraryArtist(item.artist, item.artistId)}
                >
                  {item.artist}
                </MediaLabel>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
