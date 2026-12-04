import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { DownloadQualitySettings } from '../downloads/download-quality-settings';
import { View } from 'react-native';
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
  const { session, disconnect } = useSession();
  const reset = useMutation({ mutationFn: disconnect, networkMode: 'always' });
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
              Disconnect to change servers or accounts. This stops playback and
              removes downloads, cached library data and saved credentials on
              this device.
            </Text>
            <Button
              variant="secondary"
              loading={reset.isPending}
              onPress={() => reset.mutate()}
            >
              Disconnect account
            </Button>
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
