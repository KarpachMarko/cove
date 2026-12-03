import { ScrollView, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type { Gesture } from 'react-native-gesture-handler';
import Slider from '@react-native-community/slider';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react-native';
import {
  usePlaybackActions,
  usePlaybackQueue,
  usePlaybackStatus,
} from './playback-provider';
import { Artwork } from '../../components/ui/artwork';
import { Button, IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { Notice } from '../../components/ui/screen';
export function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function PlayerScreen({
  expanded,
  onQueue,
  dismissArtwork,
}: {
  expanded: boolean;
  onQueue: () => void;
  dismissArtwork: ReturnType<typeof Gesture.Pan>;
}) {
  const { current, error, entries } = usePlaybackQueue();
  const { toggle, previous, next, seek, artwork } = usePlaybackActions();
  const status = usePlaybackStatus();
  if (!current)
    return (
      <View className="flex-1">
        <Notice
          title="Nothing playing yet"
          message="Choose a song from your library."
        />
      </View>
    );
  return (
    <View className="flex-1">
      <ScrollView contentContainerClassName="mx-auto w-full max-w-xl grow justify-center gap-5 px-7 py-6">
        <GestureDetector gesture={dismissArtwork}>
          <View collapsable={false} className="mx-auto w-full max-w-[350px]">
            <Artwork
              uri={artwork(current, expanded ? 1000 : 160)}
              size="large"
            />
          </View>
        </GestureDetector>
        <View className="gap-1">
          <Text variant="heading" className="text-2xl">
            {current.title}
          </Text>
          <Text className="text-primary">{current.artist}</Text>
          <Text variant="caption">{current.album}</Text>
        </View>
        <View>
          <Slider
            accessibilityLabel="Playback position"
            disabled={!status.loaded || status.duration <= 0}
            minimumValue={0}
            maximumValue={Math.max(1, status.duration)}
            value={status.currentTime}
            onSlidingComplete={seek}
            minimumTrackTintColor={colors.primary}
            maximumTrackTintColor={colors.line}
            thumbTintColor={colors.primary}
          />
          <View className="flex-row justify-between">
            <Text variant="caption">{time(status.currentTime)}</Text>
            <Text variant="caption">{time(status.duration)}</Text>
          </View>
        </View>
        <View className="flex-row items-center justify-evenly">
          <IconButton
            tint={colors.foreground}
            size={30}
            icon={SkipBack}
            label="Previous track"
            onPress={previous}
          />
          <IconButton
            tint={colors.foreground}
            size={30}
            icon={status.playing ? Pause : Play}
            label={status.playing ? 'Pause' : 'Play'}
            onPress={toggle}
          />
          <IconButton
            tint={colors.foreground}
            size={30}
            icon={SkipForward}
            label="Next track"
            disabled={status.currentIndex >= entries.length - 1}
            onPress={next}
          />
        </View>
        {status.buffering && (
          <Text accessibilityLiveRegion="polite" variant="caption">
            Buffering audio…
          </Text>
        )}
        {error && (
          <Text accessibilityRole="alert" className="text-primary">
            {error}
          </Text>
        )}
        <Button variant="secondary" onPress={onQueue}>
          View queue
        </Button>
      </ScrollView>
    </View>
  );
}
