import { z } from 'zod';
import { ScrollView, Switch, View } from 'react-native';
import { useForm } from '@tanstack/react-form';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { X } from 'lucide-react-native';
import type { RootStackParams } from '../../app/navigation-types';
import { Button, IconButton } from '../../components/ui/button';
import { RadioGroup } from '../../components/ui/radio-group';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { useAutoDownloadStatus } from './auto-downloads';
import {
  downloadNetworkSchema,
  downloadSourceKey,
  type DownloadPreferences,
  type DownloadSource,
} from './download-preferences';
import { useDownloadPreferences } from './use-download-preferences';

const networks = [
  { value: 'wifi', label: 'Unmetered Wi-Fi or Ethernet' },
  { value: 'any', label: 'Any network, including mobile data' },
] as const;
export const sourceKinds = ['album', 'artist', 'playlist'] as const;

export function AutoDownloadSettings() {
  const { settings, save } = useDownloadPreferences();
  const status = useAutoDownloadStatus();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  if (settings.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (settings.isError)
    return (
      <Screen>
        <Notice
          title="Could not load download settings"
          retry={() => {
            void settings.refetch();
          }}
        />
      </Screen>
    );
  return (
    <Screen>
      <ScrollView>
        <PageHeading title="Automatic downloads" />
        <DownloadControls
          preferences={settings.data}
          saving={save.isPending}
          save={async (next) => {
            await save.mutateAsync(next).catch(() => undefined);
          }}
          add={(kind) => navigation.navigate('DownloadSources', { kind })}
        />
        <View className="gap-2 px-5 pb-8">
          {save.isError && (
            <Text accessibilityRole="alert">
              Could not save your download settings.
            </Text>
          )}
          {status.configured && !status.allowed && (
            <Text variant="caption">Waiting for an allowed network.</Text>
          )}
          {(status.catalog.isError || status.catalog.data?.failed) && (
            <Text variant="caption">
              Some music could not be refreshed. Cove will try again when it
              syncs.
            </Text>
          )}
        </View>
      </ScrollView>
    </Screen>
  );
}

function DownloadControls({
  preferences,
  saving,
  save,
  add,
}: {
  preferences: DownloadPreferences;
  saving: boolean;
  save: (next: DownloadPreferences) => Promise<void>;
  add: (kind: DownloadSource['kind']) => void;
}) {
  const form = useForm({
    defaultValues: { network: preferences.network },
    validators: { onSubmit: z.object({ network: downloadNetworkSchema }) },
    onSubmit: async ({ value }) => {
      await save({ ...preferences, network: value.network });
    },
  });
  return (
    <View className="gap-5 px-5 pb-5">
      <View className="gap-3 rounded-2xl border border-line p-4">
        <Text variant="heading">Download network</Text>
        <Text variant="caption">
          Applies to manual and automatic downloads.
        </Text>
        <form.Field name="network">
          {(field) => (
            <RadioGroup
              label="Download network"
              options={networks}
              selected={preferences.network}
              disabled={saving}
              onChange={(value) => {
                field.handleChange(value);
                void form.handleSubmit();
              }}
            />
          )}
        </form.Field>
      </View>
      <View className="gap-3 rounded-2xl border border-line p-4">
        <View className="flex-row items-center gap-3">
          <Text variant="label" className="flex-1">
            Download all library songs
          </Text>
          <Switch
            accessibilityLabel="Download all library songs"
            value={preferences.all}
            disabled={saving}
            onValueChange={(all) => {
              void save({ ...preferences, all });
            }}
            trackColor={{ true: colors.primary }}
          />
        </View>
        <Text variant="caption">
          Cove checks for new songs while open and when your device allows
          background work. Turning off automatic downloads keeps copies already
          on this device.
        </Text>
      </View>
      <View className="gap-2 rounded-2xl border border-line p-4">
        <Text variant="heading">Selected music</Text>
        <Text variant="caption">
          {preferences.all
            ? 'Your selections are saved while the whole library is enabled.'
            : 'Tap a limit to cycle through 256 MB, 1 GB, 4 GB and unlimited. Limits stop new downloads and keep existing copies.'}
        </Text>
        {preferences.sources.map((source) => (
          <View
            key={downloadSourceKey(source)}
            className="flex-row items-center gap-2"
          >
            <View className={`flex-1 ${preferences.all ? 'opacity-50' : ''}`}>
              <Text>{source.name}</Text>
              <Text variant="caption" className="capitalize">
                {source.kind}
              </Text>
              <Button
                variant="ghost"
                disabled={saving || preferences.all}
                onPress={() => {
                  const limits = [256, 1024, 4096].map(
                    (mb) => mb * 1024 * 1024,
                  );
                  const limit = limits.find(
                    (bytes) => bytes > (source.limit ?? 0),
                  );
                  void save({
                    ...preferences,
                    sources: preferences.sources.map((item) =>
                      item === source ? { ...item, limit } : item,
                    ),
                  });
                }}
              >
                {source.limit
                  ? 'Limit: ' + source.limit / 1024 / 1024 + ' MB'
                  : 'Limit: Unlimited'}
              </Button>
            </View>
            <IconButton
              icon={X}
              label={`Stop downloading ${source.name} automatically`}
              disabled={saving || preferences.all}
              onPress={() => {
                void save({
                  ...preferences,
                  sources: preferences.sources.filter(
                    (item) =>
                      downloadSourceKey(item) !== downloadSourceKey(source),
                  ),
                });
              }}
            />
          </View>
        ))}
        {sourceKinds.map((kind) => (
          <Button
            key={kind}
            variant="secondary"
            disabled={saving || preferences.all}
            onPress={() => add(kind)}
          >{`Choose ${kind === 'artist' ? 'artists' : `${kind}s`}`}</Button>
        ))}
      </View>
    </View>
  );
}
