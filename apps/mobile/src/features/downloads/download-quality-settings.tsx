import { View } from 'react-native';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { RadioGroup } from '../../components/ui/radio-group';
import { Text } from '../../components/ui/text';
import { offlineStore } from '../../platform/offline-store';
import { downloadQualitySchema, type DownloadQuality } from './download-model';
import { downloadQualityKey, useDownloadQuality } from './downloads';
const options: ReadonlyArray<{ value: DownloadQuality; label: string }> = [
  { value: 'original', label: 'Original' },
  { value: 'high', label: 'Up to 320 kbps MP3' },
  { value: 'data-saver', label: 'Up to 128 kbps MP3' },
];
export function DownloadQualitySettings() {
  const cache = useQueryClient();
  const current = useDownloadQuality();
  const save = useMutation({
    mutationFn: offlineStore.saveQuality,
    networkMode: 'always',
    onSuccess: (_, quality) => cache.setQueryData(downloadQualityKey, quality),
  });
  const form = useForm({
    defaultValues: { quality: current.data ?? 'original' },
    validators: { onSubmit: z.object({ quality: downloadQualitySchema }) },
    onSubmit: async ({ value }) => {
      await save.mutateAsync(value.quality).catch(() => undefined);
    },
  });
  return (
    <View className="gap-2">
      <Text variant="heading">Download quality</Text>
      <Text variant="caption">
        Applies to future downloads. Use Replace download in a song’s menu to
        update an existing copy. MP3 options require server transcoding.
      </Text>
      <form.Field name="quality">
        {(field) => (
          <RadioGroup
            label="Download quality"
            options={options}
            selected={current.data}
            disabled={current.isPending || save.isPending}
            onChange={(value) => {
              field.handleChange(value);
              void form.handleSubmit();
            }}
          />
        )}
      </form.Field>
      <Text variant="caption">Downloads run while Cove is open.</Text>
      {(current.isError || save.isError) && (
        <Text accessibilityRole="alert">Could not save download quality.</Text>
      )}
    </View>
  );
}
