import { ActivityIndicator, Pressable, View } from 'react-native';
import { ListMusic, Pause, Play, SkipForward } from 'lucide-react-native';
import {
  usePlaybackActions,
  usePlaybackBusy,
  usePlaybackQueue,
  usePlaybackSummary,
} from './playback-provider';
import { MiniPlayerGesture, useOpenPlayer } from './player-overlay';
import { Artwork } from '../../components/ui/artwork';
import { IconButton } from '../../components/ui/button';
import { colors } from '../../theme/tokens';
import { Text } from '../../components/ui/text';
export function MiniPlayer() {
  const open = useOpenPlayer();
  const { current, currentIndex, entries, error } = usePlaybackQueue();
  const { playing, buffering, message } = usePlaybackSummary();
  const { toggle, next, artwork } = usePlaybackActions();
  const busy = usePlaybackBusy();
  if (!current)
    return error || busy ? (
      <View className="mx-3 mb-2 min-h-14 flex-row items-center justify-center rounded-2xl bg-secondary px-3">
        {busy ? (
          <ActivityIndicator
            color={colors.primary}
            accessibilityLabel="Loading track"
          />
        ) : (
          <Text accessibilityLiveRegion="polite" variant="caption">
            {error}
          </Text>
        )}
      </View>
    ) : null;
  return (
    <View className="mx-3 mb-2 flex-row items-center gap-1 rounded-2xl bg-secondary px-2 py-1">
      <MiniPlayerGesture>
        <Pressable
          onPress={() => open()}
          accessibilityRole="button"
          accessibilityLabel={`Open now playing: ${current.title}`}
          className="min-h-12 flex-row items-center gap-3"
        >
          <Artwork uri={artwork(current, 160)} />
          <View className="flex-1">
            <Text variant="label" numberOfLines={1}>
              {current.title}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {error ?? message ?? current.artist}
            </Text>
          </View>
        </Pressable>
      </MiniPlayerGesture>
      {busy || (buffering && !error) ? (
        <View className="min-w-12 items-center justify-center">
          <ActivityIndicator
            color={colors.primary}
            accessibilityLabel="Loading track"
          />
        </View>
      ) : (
        <IconButton
          tint={colors.foreground}
          icon={playing ? Pause : Play}
          label={playing ? 'Pause' : 'Play'}
          onPress={toggle}
        />
      )}
      <IconButton
        tint={colors.foreground}
        icon={SkipForward}
        label="Next track"
        disabled={currentIndex >= entries.length - 1}
        onPress={next}
      />
      <IconButton
        tint={colors.foreground}
        icon={ListMusic}
        label="Show queue"
        onPress={() => open(true)}
      />
    </View>
  );
}
