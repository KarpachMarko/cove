import { View } from 'react-native';
import type { ProviderTrack, Song } from '@cove/core';
import { usePlaybackActions } from '../playback/playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { Play } from 'lucide-react-native';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { providerLabels } from './provider-labels';
import { ProviderRequestButton, useProviderRequest } from './provider-request';

export function ProviderRow({
  track,
  match,
}: {
  track: ProviderTrack;
  match?: Song;
}) {
  const playback = usePlaybackActions();
  const request = useProviderRequest(track);
  return (
    <View className="gap-2 border-b border-line px-5 py-2">
      <View className="flex-row items-center gap-3">
        <Artwork uri={track.artwork} />
        <View className="flex-1 gap-1">
          <Text variant="label" numberOfLines={1}>
            {track.title}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {track.album ? `${track.artist} · ${track.album}` : track.artist}
          </Text>
          <View className="self-start rounded-md bg-secondary px-2 py-0.5">
            <Text className="text-xs text-muted">
              {match
                ? 'In your library'
                : request.submitted
                  ? 'Request submitted'
                  : providerLabels[track.provider]}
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
            <ProviderRequestButton request={request} />
          </>
        )}
      </View>
      {request.error && (
        <Text accessibilityRole="alert" className="text-primary">
          {request.error.message}
        </Text>
      )}
    </View>
  );
}
