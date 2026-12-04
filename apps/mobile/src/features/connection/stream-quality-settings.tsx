import { View } from 'react-native';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { streamQualitySchema } from '@cove/core';
import type { StreamQuality } from '@cove/core';
import { RadioGroup } from '../../components/ui/radio-group';
import { Text } from '../../components/ui/text';
import { streamQualityStorage } from '../../platform/credentials';

const options: ReadonlyArray<{ value: StreamQuality; label: string }> = [
  { value: 'server', label: 'Server default' },
  { value: 'original', label: 'Original' },
  { value: 'high', label: 'Up to 320 kbps' },
  { value: 'data-saver', label: 'Up to 128 kbps' },
];
const qualityKey = ['settings', 'stream-quality'] as const;

export function useStreamQuality() {
  return useQuery({
    queryKey: qualityKey,
    queryFn: streamQualityStorage.load,
    staleTime: Infinity,
    networkMode: 'always',
  });
}

export function StreamQualitySettings() {
  const cache = useQueryClient();
  const current = useStreamQuality();
  const save = useMutation({
    mutationFn: streamQualityStorage.save,
    networkMode: 'always',
    onSuccess: (_, quality) => cache.setQueryData(qualityKey, quality),
  });
  const form = useForm({
    defaultValues: { quality: current.data ?? 'server' },
    validators: { onSubmit: z.object({ quality: streamQualitySchema }) },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value.quality);
      } catch {
        // Keep the last saved option selected.
      }
    },
  });
  return (
    <View className="gap-2">
      <Text variant="heading">Streaming quality</Text>
      <Text variant="caption">
        Applies when you start a new Navidrome queue. Your server can cap the
        bitrate.
      </Text>
      <form.Field name="quality">
        {(field) => (
          <RadioGroup
            label="Streaming quality"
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
      {(current.isError || save.isError) && (
        <Text accessibilityRole="alert" className="text-primary">
          Could not access streaming quality settings.
        </Text>
      )}
    </View>
  );
}
