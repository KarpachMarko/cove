import { View } from 'react-native';
import type { ProviderTrack, Song } from '@cove/core';
import { MoreHorizontal } from 'lucide-react-native';
import { Pressable } from '../../components/ui/pressable';
import { MediaLabel, useMediaLinks } from '../library/media-links';
import { useSongActions } from '../playback/song-actions';
import {
  providerSong,
  usePlaybackActions,
} from '../playback/playback-provider';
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
  const links = useMediaLinks();
  const openActions = useSongActions();
  const showActions = () => openActions({ song: match ?? providerSong(track) });
  const albumLink = links.album(
    track.album,
    match?.albumId,
    track.albumTarget
      ? {
          target: track.albumTarget,
          provider: track.provider,
          title: track.album,
          artist: track.artist,
          artistTarget: track.artistTarget,
          artwork: track.artwork,
        }
      : undefined,
  );
  const request = useProviderRequest(track);
  return (
    <View className="gap-2 border-b border-line px-5 py-2">
      <View className="flex-row items-center gap-3">
        <Artwork uri={track.artwork} />
        <View className="flex-1 gap-1">
          <Pressable
            className="self-start rounded-sm"
            accessibilityRole="button"
            onLongPress={showActions}
            onPress={() => {
              if (match) playback.play([match]);
              else if (track.readable !== false) playback.playProvider(track);
              else showActions();
            }}
          >
            <Text variant="label" numberOfLines={1}>
              {track.title}
            </Text>
          </Pressable>
          <View className="flex-row flex-wrap gap-x-1">
            <Text variant="caption" numberOfLines={1}>
              {track.artist}
            </Text>
            {!!track.album && (
              <>
                <Text variant="caption">·</Text>
                <MediaLabel
                  variant="caption"
                  numberOfLines={1}
                  onPress={albumLink}
                  onLongPress={showActions}
                >
                  {track.album}
                </MediaLabel>
              </>
            )}
          </View>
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
        <IconButton
          icon={MoreHorizontal}
          label={`Actions for ${track.title}`}
          onPress={showActions}
        />
      </View>
      {request.error && (
        <Text accessibilityRole="alert" className="text-primary">
          {request.error.message}
        </Text>
      )}
    </View>
  );
}
