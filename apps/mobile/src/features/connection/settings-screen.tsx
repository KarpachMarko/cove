import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { DownloadQualitySettings } from '../downloads/download-quality-settings';
import { Alert, View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { offlineStore } from '../../platform/offline-store';
import { FormScrollView } from '../../components/ui/form-scroll-view';
import { StreamQualitySettings } from './stream-quality-settings';
import { PlaylistPositionSettings } from '../playlists/playlist-position-settings';
import { ZenSyncConnectionForm } from './zensync-connection-form';
import { useMutation } from '@tanstack/react-query';
import { useSession } from '../../app/session';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { PageHeading, Screen } from '../../components/ui/screen';
export function SettingsScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { session, connect, disconnect } = useSession();
  const reset = useMutation({ mutationFn: disconnect, networkMode: 'always' });
  const remove = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      if (!session?.accountId) return;
      try {
        await offlineStore.clear(session.accountId);
        // A fresh local ID remounts the download cache and prevents late
        // writes from old batches from repopulating the cleared library.
        await connect({ ...session, accountId: Crypto.randomUUID() });
      } catch (error) {
        offlineStore.open(session.accountId);
        throw error;
      }
    },
  });
  function confirmRemoval() {
    if (!session) return;
    Alert.alert(
      'Delete offline data?',
      `Remove downloaded songs, artwork, offline playlists and automatic download settings for ${session.navidrome.username} on ${session.navidrome.url} from this device? Playback will stop. You’ll stay signed in. Your server library won’t change.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete offline data',
          style: 'destructive',
          onPress: () => remove.mutate(),
        },
      ],
    );
  }
  return (
    <Screen>
      <FormScrollView>
        <PageHeading title="Settings" />
        <View className="gap-5 px-5 pb-8">
          <View className="gap-4 rounded-2xl border border-line bg-surface p-4">
            <StreamQualitySettings />
          </View>
          <View className="rounded-2xl border border-line bg-surface p-4">
            <DownloadQualitySettings />
            <Button
              className="mt-3"
              variant="secondary"
              onPress={() => navigation.navigate('AutoDownloads')}
            >
              Automatic downloads
            </Button>
          </View>
          <View className="rounded-2xl border border-line bg-surface p-4">
            <PlaylistPositionSettings />
          </View>
          <View className="gap-3 rounded-2xl border border-line bg-surface p-4">
            <Text variant="heading" accessibilityRole="header">
              Navidrome
            </Text>
            <Text>{session?.navidrome.url}</Text>
            <Text variant="caption">
              Connected as {session?.navidrome.username}
            </Text>
            <Text variant="caption">
              Signing out stops playback and removes saved credentials. Sign
              back in to the same server and account to use your downloads
              again.
            </Text>
            <Button
              variant="secondary"
              disabled={remove.isPending}
              loading={reset.isPending}
              onPress={() => reset.mutate()}
            >
              Sign out
            </Button>
            <Button
              variant="ghost"
              loading={remove.isPending}
              disabled={reset.isPending}
              onPress={confirmRemoval}
            >
              Delete offline data
            </Button>
            {remove.error && (
              <Text accessibilityRole="alert" className="text-primary">
                Could not delete all offline data. Please try again.
              </Text>
            )}
            {reset.error && (
              <Text accessibilityRole="alert" className="text-primary">
                {reset.error.message}
              </Text>
            )}
          </View>
          <View className="rounded-2xl border border-line bg-surface p-4">
            <ZenSyncConnectionForm />
          </View>
        </View>
      </FormScrollView>
    </Screen>
  );
}
