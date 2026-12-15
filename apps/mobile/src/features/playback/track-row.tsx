import { View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { MoreHorizontal } from 'lucide-react-native';
import { memo } from 'react';
import type { Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Artwork } from '../../components/ui/artwork';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { IconButton } from '../../components/ui/button';
import { usePlaybackActions } from './playback-provider';
import { useSongActions } from './song-actions';
import { SwipeTrack } from './swipe-track';

export const TrackRow = memo(function TrackRow({
  song,
  onPlay,
  trailing,
  trackNumber,
  playbackIndex,
  excludePlaylistId,
  onRemoveFromPlaylist,
}: {
  song: Song;
  onPlay?: (song: Song, index: number) => void;
  trailing?: React.ReactNode;
  trackNumber?: number;
  playbackIndex?: number;
  excludePlaylistId?: string;
  onRemoveFromPlaylist?: () => void;
}) {
  const { library } = useServices();
  const playback = usePlaybackActions();
  const openActions = useSongActions();
  const showActions = () =>
    openActions({ song, excludePlaylistId, onRemoveFromPlaylist });
  return (
    <SwipeTrack
      getSong={() => song}
      label={`Play ${song.title} by ${song.artist}`}
      onPress={() => {
        if (onPlay) onPlay(song, playbackIndex ?? 0);
        else playback.play([song]);
      }}
      showActions={showActions}
    >
      {(body, menu) => (
        <View className="flex-row items-center gap-1 px-5 py-1">
          <Pressable
            {...body}
            className="min-h-14 flex-1 flex-row items-center gap-3 py-1"
          >
            {trackNumber !== undefined ? (
              <Text variant="caption" className="w-7 text-center">
                {trackNumber}
              </Text>
            ) : (
              <Artwork uri={library.artwork(song.coverArt, 160)} />
            )}
            <View className="flex-1 gap-1">
              <Text numberOfLines={1}>{song.title}</Text>
              <Text variant="caption" numberOfLines={1}>
                {song.artist}
              </Text>
            </View>
          </Pressable>
          {trailing}
          <IconButton
            icon={MoreHorizontal}
            label={`Actions for ${song.title}`}
            tint={colors.foreground}
            onPress={menu}
          />
        </View>
      )}
    </SwipeTrack>
  );
});
