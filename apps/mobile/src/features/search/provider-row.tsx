import { ActivityIndicator, View } from 'react-native';
import { useMutation, useMutationState } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import type { ProviderTrack, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { usePlaybackActions } from '../playback/playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { Check, Play, Plus } from 'lucide-react-native';
import { colors } from '../../theme/tokens';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
export function ProviderRow({
  track,
  match,
}: {
  track: ProviderTrack;
  match?: Song;
}) {
  const { providers, providerKey } = useServices();
  const playback = usePlaybackActions();
  const mutationKey = ['providers', providerKey, 'request', track.target];
  // Retain request identity/status across virtualized row unmounts and search changes.
  // The authenticated QueryClient owns this state and is discarded on disconnect.
  const previous = useMutationState({
    filters: { mutationKey, exact: true },
    select: (mutation) => ({
      key:
        typeof mutation.state.variables === 'string'
          ? mutation.state.variables
          : undefined,
      status: mutation.state.status,
      error: mutation.state.error,
    }),
  }).at(-1);
  const request = useMutation({
    mutationKey,
    gcTime: Infinity,
    mutationFn: (key: string) => {
      if (!providers) throw new Error('Connect ZenSync first.');
      return providers.requestTrack(track.target, key);
    },
  });
  const submitted = previous?.status === 'success';
  return (
    <View className="gap-2 border-b border-line px-5 py-2">
      <View className="flex-row items-center gap-3">
        <Artwork uri={track.artwork} />
        <View className="flex-1 gap-1">
          <Text variant="label" numberOfLines={1}>
            {track.title}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {track.artist} · {track.album}
          </Text>
          <View className="self-start rounded-md bg-secondary px-2 py-0.5">
            <Text className="text-xs text-muted">
              {match
                ? 'In your library'
                : submitted
                  ? 'Request submitted'
                  : 'Available from provider'}
            </Text>
          </View>
        </View>
        {match ? (
          <IconButton
            icon={Play}
            label="Play from library"
            onPress={() => playback.play([match])}
          />
        ) : (
          <>
            {track.readable !== false && (
              <IconButton
                icon={Play}
                label={`Play ${track.title} from provider`}
                onPress={() => playback.playProvider(track)}
              />
            )}
            {previous?.status === 'pending' ? (
              <ActivityIndicator
                accessibilityLabel="Submitting request"
                color={colors.primary}
              />
            ) : (
              <IconButton
                icon={submitted ? Check : Plus}
                label={submitted ? 'Request submitted' : 'Request for library'}
                disabled={submitted}
                onPress={() =>
                  request.mutate(previous?.key ?? Crypto.randomUUID())
                }
              />
            )}
          </>
        )}
      </View>
      {previous?.error && (
        <Text accessibilityRole="alert" className="text-primary">
          {previous.error.message}
        </Text>
      )}
    </View>
  );
}
