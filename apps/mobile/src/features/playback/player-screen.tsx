import { useMemo } from 'react';
import Animated from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTrackSwipe } from './track-gestures';
import { ScrollView, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Slider from '@react-native-community/slider';
import {
  Download,
  Check,
  X,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { libraryMatch } from '@cove/core';
import type { ProviderTrack, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { MediaLabel, useMediaLinks } from '../library/media-links';
import { useDownloads } from '../downloads/downloads';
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

function PlayerDownloadAction({ song }: { song: Song }) {
  const { saved, transfers, download, cancel } = useDownloads();
  const downloaded = saved.data?.some((copy) => copy.song.id === song.id);
  const transfer = transfers.find((item) => item.song.id === song.id);
  const active = transfer && transfer.state !== 'failed';
  return (
    <IconButton
      icon={active ? X : downloaded ? Check : Download}
      label={
        active
          ? 'Cancel download'
          : downloaded
            ? 'Downloaded'
            : transfer
              ? 'Retry download'
              : 'Download song'
      }
      disabled={downloaded && !active}
      onPress={() => (active ? cancel(song.id) : download.mutate(song))}
    />
  );
}

function PlayerLibraryAction({ track }: { track: ProviderTrack }) {
  const { library } = useServices();
  const request = useProviderRequest(track);
  const matches = useQuery({
    queryKey: ['library', 'search', 'provider-track', track.title],
    queryFn: ({ signal }) => library.search(track.title, 0, signal),
  });
  if (matches.isPending) return null;
  const match = libraryMatch(track, matches.data?.song ?? []);
  if (match) return <PlayerDownloadAction song={match} />;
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
  onShowQueue,
  onNavigate,
}: {
  expanded: boolean;
  dismissArtwork: ReturnType<typeof Gesture.Pan>;
  onShowQueue: () => void;
  onNavigate: () => void;
}) {
  const links = useMediaLinks();
  const { current, error, entries, quality } = usePlaybackQueue();
  const { toggle, previous, next, seek, artwork } = usePlaybackActions();
  const status = usePlaybackStatus();
  const busy = usePlaybackBusy();
  const { repeat } = usePlaybackSummary();
  const { pan, style } = useTrackSwipe();
  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const coverGesture = useMemo(
    () =>
      Gesture.Race(
        pan.blocksExternalGesture(nativeScroll),
        dismissArtwork.blocksExternalGesture(nativeScroll),
        Gesture.Pan()
          .activeOffsetY(-10)
          .failOffsetX([-16, 16])
          .blocksExternalGesture(nativeScroll)
          .onEnd(({ translationY, velocityY }, successful) => {
            if (successful && translationY + velocityY * 0.12 < -48)
              scheduleOnRN(onShowQueue);
          }),
        Gesture.Tap()
          .numberOfTaps(2)
          .onEnd((_, successful) => {
            if (successful) scheduleOnRN(toggle);
          }),
      ),
    [dismissArtwork, nativeScroll, onShowQueue, pan, toggle],
  );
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
  const { albumId, artistId, album, artist } = current;
  const albumLink = links.album(
    album,
    albumId,
    provider?.albumTarget
      ? {
          target: provider.albumTarget,
          provider: provider.provider,
          title: album,
          artist,
          artwork: provider.artwork,
          artistTarget: provider.artistTarget,
        }
      : undefined,
  );
  const artistLink = provider
    ? links.artist(artist, artistId, provider.artistTarget)
    : links.libraryArtist(artist, artistId);
  const openAlbum =
    albumLink &&
    (() => {
      albumLink();
      onNavigate();
    });
  const openArtist =
    artistLink &&
    (() => {
      artistLink();
      onNavigate();
    });
  return (
    <View className="flex-1">
      <GestureDetector gesture={nativeScroll}>
        <ScrollView contentContainerClassName="mx-auto w-full max-w-xl grow justify-center gap-5 px-7 py-6">
          <GestureDetector gesture={coverGesture}>
            <Animated.View
              collapsable={false}
              style={style}
              className="mx-auto w-full max-w-[350px]"
            >
              <Artwork
                uri={artwork(current, expanded ? 1000 : 160)}
                size="large"
              />
            </Animated.View>
          </GestureDetector>
          <View className="flex-row items-center gap-2">
            <View className="flex-1">
              <MediaLabel
                variant="heading"
                className="text-2xl leading-7"
                style={{ includeFontPadding: false }}
                onPress={openAlbum}
              >
                {current.title}
              </MediaLabel>
              <MediaLabel
                className="leading-5 text-primary"
                numberOfLines={2}
                ellipsizeMode="tail"
                style={{ includeFontPadding: false }}
                onPress={openArtist}
              >
                {artist}
              </MediaLabel>
              {!!album && (
                <MediaLabel
                  variant="caption"
                  className="leading-4"
                  style={{ includeFontPadding: false }}
                  onPress={openAlbum}
                >
                  {album}
                </MediaLabel>
              )}
              {!!quality && (
                <Text variant="caption" className="mt-1">
                  {quality}
                </Text>
              )}
            </View>
            {expanded &&
              (provider ? (
                <PlayerLibraryAction track={provider} />
              ) : (
                <PlayerDownloadAction song={current} />
              ))}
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
      </GestureDetector>
    </View>
  );
}
