import { ScrollView, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import type { Gesture } from 'react-native-gesture-handler';
import Slider from '@react-native-community/slider';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { libraryMatch } from '@cove/core';
import type { ProviderTrack } from '@cove/core';
import { useServices } from '../../app/session';
import type { RootStackParams } from '../../app/navigation-types';
import {
  ProviderRequestButton,
  useProviderRequest,
} from '../search/provider-request';
import {
  usePlaybackActions,
  usePlaybackBusy,
  usePlaybackQueue,
  usePlaybackStatus,
  usePlaybackSummary,
} from './playback-provider';
import { QueueModeButtons } from './queue-mode-buttons';
import { Artwork } from '../../components/ui/artwork';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { Notice } from '../../components/ui/screen';

function PlayerLibraryAction({ track }: { track: ProviderTrack }) {
  const { library } = useServices();
  const request = useProviderRequest(track);
  const matches = useQuery({
    queryKey: ['library', 'search', 'provider-track', track.title],
    queryFn: ({ signal }) => library.search(track.title, 0, signal),
  });
  if (matches.isPending || libraryMatch(track, matches.data?.song ?? []))
    return null;
  return (
    <View className="items-end">
      <ProviderRequestButton request={request} />
      {request.error && (
        <Text accessibilityRole="alert" className="text-right text-primary">
          {request.error.message}
        </Text>
      )}
    </View>
  );
}

export function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}
export function PlayerScreen({
  expanded,
  dismissArtwork,
  onNavigate,
}: {
  expanded: boolean;
  dismissArtwork: ReturnType<typeof Gesture.Pan>;
  onNavigate: () => void;
}) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const { current, error, entries } = usePlaybackQueue();
  const { toggle, previous, next, seek, artwork } = usePlaybackActions();
  const status = usePlaybackStatus();
  const busy = usePlaybackBusy();
  const { repeat } = usePlaybackSummary();
  if (!current)
    return (
      <View className="flex-1">
        <Notice
          title="Nothing playing yet"
          message="Choose a song from your library."
        />
      </View>
    );
  const provider = current.providerPlayback?.track;
  const providerAlbum = provider?.albumTarget;
  const providerArtist = provider?.artistTarget;
  const { albumId, artistId, album, artist } = current;
  const openAlbum =
    provider && providerAlbum
      ? () => {
          navigation.navigate('ProviderAlbum', {
            album: {
              target: providerAlbum,
              provider: provider.provider,
              title: album,
              artist,
              artwork: provider.artwork,
            },
          });
          onNavigate();
        }
      : albumId
        ? () => {
            navigation.navigate('Album', { id: albumId, title: album });
            onNavigate();
          }
        : undefined;
  const openArtist = providerArtist
    ? () => {
        navigation.navigate('ProviderArtist', {
          artist: { target: providerArtist, name: artist },
        });
        onNavigate();
      }
    : artistId
      ? () => {
          navigation.navigate('Artist', { id: artistId, title: artist });
          onNavigate();
        }
      : undefined;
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
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <Text
              variant="heading"
              className="text-2xl leading-7"
              style={{ includeFontPadding: false }}
              accessibilityRole={openAlbum ? 'link' : undefined}
              onPress={openAlbum}
            >
              {current.title}
            </Text>
            <Text
              className="leading-5 text-primary"
              style={{ includeFontPadding: false }}
              accessibilityRole={openArtist ? 'link' : undefined}
              onPress={openArtist}
            >
              {artist}
            </Text>
            {!!album && (
              <Text
                variant="caption"
                className="leading-4"
                style={{ includeFontPadding: false }}
                accessibilityRole={openAlbum ? 'link' : undefined}
                onPress={openAlbum}
              >
                {album}
              </Text>
            )}
          </View>
          {expanded && current.providerPlayback && (
            <PlayerLibraryAction track={current.providerPlayback.track} />
          )}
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
            loading={busy || (status.buffering && !error)}
            onPress={toggle}
          />
          <IconButton
            tint={colors.foreground}
            size={30}
            icon={SkipForward}
            label="Next track"
            disabled={
              repeat !== 'all' && status.currentIndex >= entries.length - 1
            }
            onPress={next}
          />
        </View>
        <View className="items-center">
          <QueueModeButtons />
        </View>
        {error && (
          <Text accessibilityRole="alert" className="text-primary">
            {error}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}
