import { useTrackArtists } from '../search/track-artists';
import { memo, useMemo, useState } from 'react';
import Animated, {
  useAnimatedScrollHandler,
  useSharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTrackSwipe } from './track-gestures';
import { useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Slider from '@react-native-community/slider';
import {
  Download,
  MoreHorizontal,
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
import { useSongActions } from './song-actions';
import { Artwork } from '../../components/ui/artwork';
import { IconButton } from '../../components/ui/button';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { Notice } from '../../components/ui/screen';
import type { PlayerPreview } from './player-overlay';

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
export const PlayerScreen = memo(function PlayerScreen({
  artworkReady,
  preview,
  createDismiss,
  onShowQueue,
  onNavigate,
}: {
  artworkReady: boolean;
  preview?: PlayerPreview;
  createDismiss: () => ReturnType<typeof Gesture.Pan>;
  onShowQueue: () => void;
  onNavigate: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [viewportHeight, setViewportHeight] = useState(0);
  // Leave room for the scroll content's vertical padding.
  const landscapeCoverSize = Math.min(350, Math.max(0, viewportHeight - 24));
  const links = useMediaLinks();
  const openActions = useSongActions();
  const queue = usePlaybackQueue();
  const playback = usePlaybackActions();
  const playbackStatus = usePlaybackStatus();
  const busy = usePlaybackBusy();
  const current = preview?.song ?? queue.current;
  const artists = useTrackArtists(current?.providerPlayback?.track);
  const error = preview ? preview.error : queue.error;
  const quality = preview ? undefined : queue.quality;
  const status = preview?.status ?? playbackStatus;
  const toggle = preview?.toggle ?? playback.toggle;
  const loading = preview
    ? preview.loading
    : busy || (status.buffering && !error);
  const { repeat } = usePlaybackSummary();
  const { pan, style } = useTrackSwipe();
  const nativeScroll = useMemo(() => Gesture.Native(), []);
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler(({ contentOffset }) => {
    scrollY.set(contentOffset.y);
  });
  const dismissBody = useMemo(
    () =>
      createDismiss()
        .blocksExternalGesture(nativeScroll)
        .onTouchesDown((_, manager) => {
          if (scrollY.get() > 1) manager.fail();
        }),
    [createDismiss, nativeScroll, scrollY],
  );
  const previewing = Boolean(preview);
  const coverGesture = useMemo(
    () =>
      Gesture.Race(
        ...(!previewing
          ? [
              pan.blocksExternalGesture(nativeScroll),
              Gesture.Pan()
                .activeOffsetY(-10)
                .failOffsetX([-16, 16])
                .blocksExternalGesture(nativeScroll)
                .onEnd(({ translationY, velocityY }, successful) => {
                  if (successful && translationY + velocityY * 0.12 < -48)
                    scheduleOnRN(onShowQueue);
                }),
            ]
          : []),
        Gesture.Tap()
          .numberOfTaps(2)
          .onEnd((_, successful) => {
            if (successful) scheduleOnRN(toggle);
          }),
      ),
    [nativeScroll, onShowQueue, pan, previewing, toggle],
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
    !preview && albumLink
      ? () => {
          albumLink();
          onNavigate();
        }
      : undefined;
  const openArtist =
    !preview && artistLink
      ? () => {
          artistLink();
          onNavigate();
        }
      : undefined;
  return (
    <GestureDetector gesture={dismissBody}>
      <View collapsable={false} className="flex-1 items-center">
        <GestureDetector gesture={nativeScroll}>
          <Animated.ScrollView
            className={`w-full ${landscape ? 'max-w-5xl' : 'max-w-xl'}`}
            onScroll={onScroll}
            scrollEventThrottle={16}
            contentContainerClassName={
              landscape
                ? 'grow flex-row items-center justify-center gap-8 px-7 py-3'
                : 'grow justify-center gap-5 px-7 py-6'
            }
            onLayout={({ nativeEvent }) =>
              setViewportHeight(nativeEvent.layout.height)
            }
          >
            <GestureDetector gesture={coverGesture}>
              <View
                collapsable={false}
                className={
                  landscape
                    ? 'flex-1 self-stretch justify-center'
                    : '-mx-7 px-7'
                }
              >
                <Animated.View
                  style={
                    landscape && viewportHeight > 0
                      ? [style, { maxWidth: landscapeCoverSize }]
                      : style
                  }
                  className="mx-auto w-full max-w-[350px]"
                >
                  <Artwork
                    uri={playback.artwork(current, artworkReady ? 1000 : 160)}
                    size="large"
                  />
                </Animated.View>
              </View>
            </GestureDetector>
            <View
              className={
                landscape ? 'min-w-0 max-w-[440px] flex-1 gap-3' : 'gap-5'
              }
            >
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
                    {artists ?? artist}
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
                {!preview &&
                  (provider ? (
                    artworkReady && <PlayerLibraryAction track={provider} />
                  ) : (
                    <PlayerDownloadAction song={current} />
                  ))}
                {!preview && (
                  <IconButton
                    icon={MoreHorizontal}
                    label={`Actions for ${current.title}`}
                    tint={colors.foreground}
                    onPress={() => openActions({ song: current })}
                  />
                )}
              </View>
              <View>
                <Slider
                  accessibilityLabel="Playback position"
                  disabled={!status.loaded || status.duration <= 0}
                  minimumValue={0}
                  maximumValue={Math.max(1, status.duration)}
                  value={status.currentTime}
                  onSlidingComplete={preview?.seek ?? playback.seek}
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
                {!preview && (
                  <IconButton
                    tint={colors.foreground}
                    size={30}
                    icon={SkipBack}
                    label="Previous track"
                    onPress={playback.previous}
                  />
                )}
                <IconButton
                  tint={colors.foreground}
                  size={30}
                  icon={status.playing ? Pause : Play}
                  label={status.playing ? 'Pause' : 'Play'}
                  loading={loading}
                  disabled={loading && previewing}
                  onPress={toggle}
                />
                {!preview && (
                  <IconButton
                    tint={colors.foreground}
                    size={30}
                    icon={SkipForward}
                    label="Next track"
                    disabled={
                      repeat !== 'all' &&
                      status.currentIndex >= queue.entries.length - 1
                    }
                    onPress={playback.next}
                  />
                )}
              </View>
              {!preview && (
                <View className="items-center">
                  <QueueModeButtons />
                </View>
              )}
              {error && (
                <Text accessibilityRole="alert" className="text-primary">
                  {error}
                </Text>
              )}
            </View>
          </Animated.ScrollView>
        </GestureDetector>
      </View>
    </GestureDetector>
  );
});
