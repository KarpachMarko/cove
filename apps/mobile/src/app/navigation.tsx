import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { PropsWithChildren } from 'react';
import {
  NavigationContainer,
  DefaultTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import {
  BottomTabBar,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import { ChevronLeft, Library, Search } from 'lucide-react-native';
import type { RootStackParams, TabParams } from './navigation-types';
import { AutoDownloadSettings } from '../features/downloads/auto-download-settings';
import { DownloadSourcePicker } from '../features/downloads/download-source-picker';
import { DownloadedScreen } from '../features/downloads/downloaded-screen';
import { LibraryScreen } from '../features/library/library-screen';
import { CollectionScreen } from '../features/library/collection-screen';
import { AlbumScreen } from '../features/library/album-screen';
import { ArtistScreen } from '../features/library/artist-screen';
import { PlaylistScreen } from '../features/playlists/playlist-screen';
import { CatalogSearch, SearchScreen } from '../features/search/search-screen';
import { ReplaceSongScreen } from '../features/search/replace-song-screen';
import {
  ProviderAlbumScreen,
  ProviderArtistScreen,
} from '../features/search/provider-details';
import { SettingsScreen } from '../features/connection/settings-screen';
import { PlayerOverlay } from '../features/playback/player-overlay';
import { MiniPlayer } from '../features/playback/mini-player';
import { colors } from '../theme/tokens';
import { Pressable } from '../components/ui/pressable';
import { IconButton } from '../components/ui/button';
const navigationRef = createNavigationContainerRef<RootStackParams>();
const Stack = createNativeStackNavigator<RootStackParams>();
const Tabs = createBottomTabNavigator<TabParams>();
function Footer({ children }: PropsWithChildren) {
  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      {children}
      <MiniPlayer />
    </SafeAreaView>
  );
}
function HomeTabs() {
  return (
    <Tabs.Navigator
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarButton: ({
          children,
          onPress,
          onLongPress,
          style,
          testID,
          role,
          'aria-label': label,
          'aria-selected': selected,
          accessibilityLargeContentTitle,
          accessibilityShowsLargeContentViewer,
        }) => (
          <Pressable
            onPress={onPress}
            onLongPress={onLongPress}
            style={style}
            testID={testID}
            role={role}
            aria-label={label}
            aria-selected={selected}
            accessibilityLargeContentTitle={accessibilityLargeContentTitle}
            accessibilityShowsLargeContentViewer={
              accessibilityShowsLargeContentViewer
            }
          >
            {children}
          </Pressable>
        ),
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.line,
        },
        sceneStyle: { backgroundColor: colors.background },
      }}
      tabBar={(props) => (
        <View className="bg-background">
          <MiniPlayer />
          <BottomTabBar {...props} />
        </View>
      )}
    >
      <Tabs.Screen
        name="Library"
        component={LibraryScreen}
        options={{
          tabBarIcon: ({ color, size }) => (
            <Library color={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="Search"
        component={SearchScreen}
        options={{
          tabBarIcon: ({ color, size }) => <Search color={color} size={size} />,
        }}
      />
    </Tabs.Navigator>
  );
}
export function Navigation() {
  return (
    <NavigationContainer
      ref={navigationRef}
      theme={{
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          primary: colors.primary,
          background: colors.background,
          card: colors.background,
          text: colors.foreground,
          border: colors.line,
        },
      }}
    >
      <PlayerOverlay
        onReplaceSong={(song) =>
          navigationRef.navigate('ReplaceSong', { song })
        }
      >
        <Stack.Navigator
          screenOptions={{
            contentStyle: { backgroundColor: colors.background },
            header: ({ navigation, back }) =>
              back ? (
                <View className="flex-row bg-background px-2">
                  <IconButton
                    icon={ChevronLeft}
                    label="Go back"
                    onPress={() => navigation.goBack()}
                  />
                </View>
              ) : null,
          }}
        >
          <Stack.Screen
            name="Home"
            component={HomeTabs}
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="Collection"
            options={({ route }) => ({ title: route.params.title })}
          >
            {({ route }) => (
              <Footer>
                <CollectionScreen {...route.params} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="ProviderSearch">
            {({ route }) => (
              <Footer>
                <CatalogSearch providerQuery={route.params.query} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="ReplaceSong" component={ReplaceSongScreen} />
          <Stack.Screen name="Downloaded">
            {() => (
              <Footer>
                <DownloadedScreen />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="AutoDownloads" component={AutoDownloadSettings} />
          <Stack.Screen name="DownloadSources">
            {({ route }) => <DownloadSourcePicker kind={route.params.kind} />}
          </Stack.Screen>
          <Stack.Screen name="Album" options={{ title: 'Album' }}>
            {({ route }) => (
              <Footer>
                <AlbumScreen id={route.params.id} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="Artist" options={{ title: 'Artist' }}>
            {({ route }) => (
              <Footer>
                <ArtistScreen {...route.params} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="ProviderArtist" options={{ title: 'Artist' }}>
            {({ route }) => (
              <Footer>
                <ProviderArtistScreen artist={route.params.artist} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="ProviderAlbum" options={{ title: 'Album' }}>
            {({ route }) => (
              <Footer>
                <ProviderAlbumScreen album={route.params.album} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="Playlist" options={{ title: 'Playlist' }}>
            {({ route }) => (
              <Footer>
                <PlaylistScreen id={route.params.id} />
              </Footer>
            )}
          </Stack.Screen>
          <Stack.Screen name="Connections" options={{ title: 'Settings' }}>
            {() => (
              <Footer>
                <SettingsScreen />
              </Footer>
            )}
          </Stack.Screen>
        </Stack.Navigator>
      </PlayerOverlay>
    </NavigationContainer>
  );
}
