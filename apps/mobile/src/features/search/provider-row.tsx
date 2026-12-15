import { useTrackArtists } from './track-artists';
import { View } from 'react-native';
import type { ProviderTrack, Song } from '@cove/core';
import { MoreHorizontal } from 'lucide-react-native';
import { Pressable } from '../../components/ui/pressable';
import { useSongActions } from '../playback/song-actions';
import {
  providerSong,
  usePlaybackActions,
} from '../playback/playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { SwipeTrack } from '../playback/swipe-track';
import { playable, recordingSong } from './provider-playback';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { providerLabels } from './provider-labels';
import { ProviderRequestButton, useProviderRequest } from './provider-request';

export function ProviderRow({
  track,
  visible,
  match,
  onPlay,
}: {
  track: ProviderTrack;
  visible: boolean;
  match?: Song;
  onPlay?: () => void;
}) {
  const artists = useTrackArtists(track, visible);
  const playback = usePlaybackActions();
  const openActions = useSongActions();
  const getSong = () => recordingSong({ track, match }, providerSong);
  const showActions = () =>
    openActions({ song: getSong(), providerTrack: track });
  const canPlay = playable({ track, match });
  function play() {
    if (!canPlay) showActions();
    else if (onPlay) onPlay();
    else playback.play([getSong()]);
  }
  const request = useProviderRequest(track);
  return (
    <SwipeTrack
      getSong={canPlay ? getSong : undefined}
      onPress={play}
      showActions={showActions}
      label={`${canPlay ? 'Play' : 'Actions for'} ${track.title} by ${artists}`}
    >
      {(body, menu) => (
        <View className="px-5">
          <View className="flex-row items-center gap-1">
            <Pressable
              {...body}
              className="flex-1 flex-row items-center gap-3 py-2"
            >
              <Artwork uri={track.artwork} />
              <View className="flex-1 gap-1">
                <Text variant="label" numberOfLines={1}>
                  {track.title}
                </Text>
                <Text variant="caption" numberOfLines={2}>
                  {artists}
                  {track.album ? ` · ${track.album}` : ''}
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
            </Pressable>
            {!match && <ProviderRequestButton request={request} />}
            <IconButton
              icon={MoreHorizontal}
              label={`Actions for ${track.title}`}
              onPress={menu}
            />
          </View>
          {request.error && (
            <Text accessibilityRole="alert" className="pb-2 text-primary">
              {request.error.message}
            </Text>
          )}
        </View>
      )}
    </SwipeTrack>
  );
}
