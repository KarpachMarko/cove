import { View } from 'react-native';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { RadioGroup } from '../../components/ui/radio-group';
import { Text } from '../../components/ui/text';
import { playlistPositionStorage } from '../../platform/playlist-position-storage';
import { playlistPositionSchema } from './playlist-position';
import type { PlaylistPosition } from './playlist-position';

const positionKey = ['settings', 'playlist-add-position'] as const;
const options: readonly { value: PlaylistPosition; label: string }[] = [
  { value: 'top', label: 'Top' },
  { value: 'bottom', label: 'Bottom' },
  { value: 'ask', label: 'Ask every time' },
];

export function usePlaylistPosition() {
  return useQuery({
    queryKey: positionKey,
    queryFn: playlistPositionStorage.load,
    staleTime: Infinity,
    networkMode: 'always',
  });
}

export function PlaylistPositionSettings() {
  const cache = useQueryClient();
  const current = usePlaylistPosition();
  const save = useMutation({
    mutationFn: playlistPositionStorage.save,
    networkMode: 'always',
    onSuccess: (_, position) => cache.setQueryData(positionKey, position),
  });
  const form = useForm({
    defaultValues: { position: current.data ?? 'bottom' },
    validators: { onSubmit: z.object({ position: playlistPositionSchema }) },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value.position);
      } catch {
        // Keep the last saved option selected.
      }
    },
  });
  return (
    <View className="gap-2">
      <Text variant="heading" accessibilityRole="header">
        Playlists
      </Text>
      <Text variant="caption">Where to add new songs</Text>
      <form.Field name="position">
        {(field) => (
          <RadioGroup
            label="Where to add new songs"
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
          Could not access playlist placement settings.
        </Text>
      )}
    </View>
  );
}
