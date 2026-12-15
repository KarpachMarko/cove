import { useTrackArtists } from '../search/track-artists';
import { ActivityIndicator, View } from 'react-native';
import { Pressable } from '../../components/ui/pressable';
import { ListMusic, Pause, Play, SkipForward } from 'lucide-react-native';
import {
  usePlaybackActions,
  usePlaybackBusy,
  usePlaybackQueue,
  usePlaybackStatus,
  usePlaybackSummary,
} from './playback-provider';
import {
  MiniPlayerGesture,
  useOpenPlayer,
  usePlayerPreview,
} from './player-overlay';
import { Artwork } from '../../components/ui/artwork';
import { IconButton } from '../../components/ui/button';
import { colors } from '../../theme/tokens';
import { Text } from '../../components/ui/text';
import type { AudioStatus } from '../../platform/audio.types';

function MiniPlayerTimeline({
  previewStatus,
}: {
  previewStatus?: AudioStatus;
}) {
  const playbackStatus = usePlaybackStatus();
  const { currentTime, duration, loaded } = previewStatus ?? playbackStatus;

  if (!loaded || !Number.isFinite(duration) || duration <= 0) return null;

  const percent = Number.isFinite(currentTime)
    ? Math.max(0, Math.min(100, (currentTime / duration) * 100))
    : 0;

  return (
    <View
      pointerEvents="none"
      className="absolute inset-x-4 bottom-0 h-0.5 overflow-hidden rounded-full bg-line"
      accessibilityRole="progressbar"
      accessibilityLabel="Playback progress"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(percent) }}
    >
      <View
        className="h-full rounded-full bg-primary"
        style={{ width: `${percent}%` }}
      />
    </View>
  );
}

export function MiniPlayer() {
  const open = useOpenPlayer();
  const { preview } = usePlayerPreview();
  const queue = usePlaybackQueue();
  const summary = usePlaybackSummary();
  const playback = usePlaybackActions();
  const busy = usePlaybackBusy();
  const current = preview?.song ?? queue.current;
  const artists = useTrackArtists(current?.providerPlayback?.track);
  const error = preview ? preview.error : queue.error;
  const playing = preview ? preview.status.playing : summary.playing;
  const loading = preview
    ? preview.loading
    : busy || (summary.buffering && !error);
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
    <MiniPlayerGesture preview={Boolean(preview)}>
      <Pressable
        onPress={() => open()}
        accessibilityRole="button"
        accessibilityLabel={`Open now playing: ${current.title}`}
        className="min-h-12 flex-1 flex-row items-center gap-3"
      >
        <Artwork uri={playback.artwork(current, 160)} />
        <View className="flex-1">
          <Text variant="label" numberOfLines={1}>
            {current.title}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {error ??
              (preview && loading
                ? 'Loading track…'
                : preview
                  ? (artists ?? current.artist)
                  : (summary.message ?? artists ?? current.artist))}
          </Text>
        </View>
      </Pressable>
      <IconButton
        tint={colors.foreground}
        icon={playing ? Pause : Play}
        label={playing ? 'Pause' : 'Play'}
        loading={loading}
        disabled={loading && Boolean(preview)}
        onPress={preview?.toggle ?? playback.toggle}
      />
      {!preview && (
        <>
          <IconButton
            tint={colors.foreground}
            icon={SkipForward}
            label="Next track"
            disabled={
              summary.repeat !== 'all' &&
              queue.currentIndex >= queue.entries.length - 1
            }
            onPress={playback.next}
          />
          <IconButton
            tint={colors.foreground}
            icon={ListMusic}
            label="Show queue"
            onPress={() => open('queue')}
          />
        </>
      )}
      <MiniPlayerTimeline previewStatus={preview?.status} />
    </MiniPlayerGesture>
  );
}
