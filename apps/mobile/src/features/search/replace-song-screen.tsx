import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { ActivityIndicator, Keyboard, View } from 'react-native';
import {
  useFocusEffect,
  useIsFocused,
  usePreventRemove,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { Pause, Play } from 'lucide-react-native';
import { ServiceError } from '@cove/core';
import type { QueueSong, ReplacementRecording } from '@cove/core';
import type { RootStackParams } from '../../app/navigation-types';
import { useServices, useSession } from '../../app/session';
import { Artwork } from '../../components/ui/artwork';
import { Button } from '../../components/ui/button';
import { Pressable } from '../../components/ui/pressable';
import { Text } from '../../components/ui/text';
import { useAudioEngine } from '../../platform/audio';
import { colors } from '../../theme/tokens';
import {
  providerSong,
  usePlaybackActions,
} from '../playback/playback-provider';
import { MiniPlayer } from '../playback/mini-player';
import { usePlayerPreview } from '../playback/player-overlay';
import { useTrackArtists } from './track-artists';
import { providerLabels } from './provider-labels';
import { CatalogSearch } from './search-screen';
import type { RecordingResult } from './search-screen';
import { offlineStore } from '../../platform/offline-store';
import { downloadReplacementsKey } from '../downloads/download-replacements';
import { ReplacementReviewScreen } from './replacement-review-screen';

type Preview = {
  result: RecordingResult;
  key: string;
  requestId: string;
  song: QueueSong;
};

function recordingKey(result: RecordingResult) {
  return result.kind === 'song'
    ? `library:${result.data.id}`
    : result.data.target;
}

export function ReplaceSongScreen({
  route,
}: NativeStackScreenProps<RootStackParams, 'ReplaceSong'>) {
  const song = route.params.song;
  const { library, providers, providerKey } = useServices();
  const { session } = useSession();
  const account = session?.accountId ?? '';
  const { pause } = usePlaybackActions();
  const cache = useQueryClient();
  const focused = useIsFocused();
  const { setPreview: setPlayerPreview } = usePlayerPreview();
  const { engine, status } = useAudioEngine();
  const [preview, setPreview] = useState<Preview>();
  const [selected, setSelected] = useState<Preview>();
  const selectedArtists = useTrackArtists(
    selected?.song.providerPlayback?.track,
  );
  const [preparing, setPreparing] = useState(false);
  const [previewError, setPreviewError] = useState<string>();
  const previewVersion = useRef(0);

  const stop = useCallback(() => {
    ++previewVersion.current;
    engine.stop();
    setPreparing(false);
    setPreview(undefined);
  }, [engine]);
  useFocusEffect(
    useCallback(
      () => () => {
        stop();
        setPlayerPreview(undefined);
      },
      [setPlayerPreview, stop],
    ),
  );
  useEffect(() => {
    if (preview && !preparing && status.playing && status.loaded)
      setSelected(preview);
  }, [preparing, preview, status.loaded, status.playing]);

  const replacements = useQuery({
    queryKey: downloadReplacementsKey(account),
    queryFn: () => offlineStore.replacements(account),
    networkMode: 'always',
  });
  const pending = replacements.data?.find(
    (item) => item.providerKey === providerKey && item.song.id === song.id,
  );
  const replace = useMutation({
    networkMode: 'always',
    mutationFn: async ({ result, requestId }: Preview) => {
      if (!providers) throw new Error('Connect ZenSync to replace songs.');
      const recording: ReplacementRecording =
        result.kind === 'song'
          ? { target: result.data.id }
          : { providerTarget: result.data.target };
      await offlineStore.ready();
      const saved = offlineStore.localCopy(account, song.id)?.copy;
      const updatingDownload = Boolean(
        saved || offlineStore.transfer(account, song.id),
      );
      const original = updatingDownload
        ? await library.song(song.id).catch(() => song)
        : song;
      const receipt = await providers.replaceSong(
        song.id,
        recording,
        requestId,
      );
      await offlineStore.saveReplacement(account, {
        id: receipt.id,
        providerKey,
        song: original,
      });
      void cache.invalidateQueries({
        queryKey: downloadReplacementsKey(account),
      });
      return { ...receipt, updatingDownload };
    },
  });
  usePreventRemove(replace.isPending, () => undefined);
  const jobId = replace.data?.id ?? pending?.id;
  const jobKey = ['providers', providerKey, 'song-replacement', jobId];
  const job = useQuery({
    queryKey: jobKey,
    queryFn: ({ signal }) => providers!.songReplacement(jobId!, signal),
    enabled: Boolean(providers && jobId),
    refetchInterval: ({ state }) =>
      state.data?.state === 'completed' ||
      state.data?.state === 'failed' ||
      (state.error instanceof ServiceError &&
        [401, 403, 404].includes(state.error.status ?? 0))
        ? false
        : 2_500,
  });
  const state = job.data?.state;
  useEffect(() => {
    if (state === 'completed')
      void cache.invalidateQueries({ queryKey: ['library'] });
  }, [cache, state]);

  const play = useCallback(
    async (result: RecordingResult) => {
      if (replace.isPending || jobId) return;
      Keyboard.dismiss();
      const key = recordingKey(result);
      setPreviewError(undefined);
      try {
        if (
          preview?.key === key &&
          !preparing &&
          status.loaded &&
          !status.finished &&
          !status.failed
        ) {
          if (status.playing) engine.pause();
          else {
            pause();
            engine.play();
          }
          return;
        }
      } catch {
        setPreviewError('Could not play this recording. Try again.');
        return;
      }
      const version = ++previewVersion.current;
      const candidate: QueueSong =
        result.kind === 'song' ? result.data : providerSong(result.data);
      setPreview({
        result,
        key,
        song: candidate,
        requestId:
          selected?.key === key ? selected.requestId : Crypto.randomUUID(),
      });
      setPreparing(true);
      try {
        engine.stop();
        pause();
        await engine.prepare();
        if (version !== previewVersion.current) return;
        const provider = candidate.providerPlayback;
        const source = provider
          ? providers?.stream(provider.track, provider.sessionId)
          : { uri: library.stream(candidate.id) };
        if (!source) throw new Error('Provider playback unavailable');
        engine.load([{ ...source, title: candidate.title }], 0);
        engine.play();
      } catch {
        if (version === previewVersion.current)
          setPreviewError('Could not play this recording. Try again.');
      } finally {
        if (version === previewVersion.current) setPreparing(false);
      }
    },
    [
      engine,
      jobId,
      library,
      pause,
      preparing,
      preview,
      providers,
      replace.isPending,
      selected,
      status.failed,
      status.finished,
      status.loaded,
      status.playing,
    ],
  );

  const playbackError =
    previewError ??
    (!preparing && preview && status.failed
      ? 'Could not play this recording. Try again.'
      : undefined);
  const waitingForPlayback = Boolean(
    preview && !playbackError && (preparing || selected !== preview),
  );
  const loading =
    waitingForPlayback ||
    Boolean(preview && status.buffering && !playbackError);
  const toggle = useCallback(() => {
    if (preview && !loading) void play(preview.result);
  }, [loading, play, preview]);
  const seek = useCallback(
    (seconds: number) => {
      const version = previewVersion.current;
      setPreviewError(undefined);
      void engine.seek(seconds).catch(() => {
        if (version === previewVersion.current)
          setPreviewError('Could not seek in this recording. Try again.');
      });
    },
    [engine],
  );

  useLayoutEffect(() => {
    if (!focused) return;
    setPlayerPreview(
      preview
        ? {
            song: preview.song,
            status: {
              ...status,
              currentTime: preparing ? 0 : status.currentTime,
              duration:
                (preparing ? 0 : status.duration) || preview.song.duration,
              playing: !preparing && status.playing,
              loaded: !preparing && status.loaded,
            },
            loading,
            error: playbackError,
            toggle,
            seek,
          }
        : undefined,
    );
  }, [
    focused,
    loading,
    playbackError,
    preparing,
    preview,
    seek,
    setPlayerPreview,
    status,
    toggle,
  ]);
  const error = replace.error;
  const submitError =
    error instanceof ServiceError &&
    (error.status === 401 || error.status === 403 || error.status === 404)
      ? 'Song replacement requires a compatible ZenSync server and an administrator API key with song-replacement:write.'
      : error?.message;

  if (providers && job.data?.review) {
    const { id, review } = job.data;
    const refreshKey = ['refresh-download', account, providerKey, id];
    return (
      <ReplacementReviewScreen
        key={review.checksum}
        id={id}
        review={review}
        providers={providers}
        onApproved={(result) => {
          cache.setQueryData(jobKey, result);
          void cache.invalidateQueries({ queryKey: refreshKey });
        }}
        onDiscarded={async (result) => {
          await offlineStore.removeReplacement(account, id);
          cache.setQueryData<NonNullable<typeof replacements.data>>(
            downloadReplacementsKey(account),
            (items) => items?.filter((item) => item.id !== id),
          );
          replace.reset();
          cache.setQueryData(jobKey, result);
          cache.removeQueries({ queryKey: refreshKey });
        }}
      />
    );
  }

  return (
    <SafeAreaView edges={['bottom']} className="flex-1 bg-background">
      <CatalogSearch
        recordingSearch={{
          source: song,
          renderResult(result, artist) {
            const key = recordingKey(result);
            const isSelected = selected?.key === key;
            const isLoading = preview?.key === key && loading;
            const isPlaying =
              preview?.key === key && !preparing && status.playing;
            const { title, album } = result.data;
            const artwork =
              result.kind === 'song'
                ? library.artwork(result.data.coverArt, 160)
                : result.data.artwork;
            const source =
              result.kind === 'song'
                ? 'Your library'
                : providerLabels[result.data.provider];
            const Icon = isPlaying ? Pause : Play;
            return (
              <Pressable
                className={`min-h-16 flex-row items-center gap-3 border-b border-line px-5 py-3 ${isSelected ? 'bg-blush' : ''}`}
                accessibilityRole="button"
                accessibilityState={{ busy: isLoading, selected: isSelected }}
                accessibilityLabel={`${isLoading ? 'Loading' : isPlaying ? 'Pause' : 'Play'} ${title}, ${artist}, ${album}, ${source}`}
                disabled={replace.isPending || Boolean(jobId)}
                onPress={() => {
                  if (!isLoading) void play(result);
                }}
              >
                <Artwork uri={artwork} />
                <View className="flex-1 gap-1">
                  <Text variant="label" numberOfLines={1}>
                    {title}
                  </Text>
                  <Text variant="caption" numberOfLines={2}>
                    {[artist, album, source].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                {isLoading ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Icon color={colors.primary} size={22} />
                )}
              </Pressable>
            );
          },
          footer: (
            <View className="gap-2 border-t border-line px-5 py-3">
              <Text variant="caption" accessibilityLiveRegion="polite">
                {state === 'completed'
                  ? replace.data?.updatingDownload
                    ? 'Replacement complete. Cove will update your download after Navidrome scans the library.'
                    : 'Replacement complete. Navidrome is updating the library.'
                  : state === 'failed'
                    ? 'Replacement failed. Open ZenSync Activity for details.'
                    : jobId
                      ? 'Replacement submitted to ZenSync.'
                      : selected
                        ? `Selected: ${selected.result.data.title} · ${selectedArtists ?? selected.result.data.artist}`
                        : 'Play a recording to select it.'}
              </Text>
              {selected && !jobId && (
                <Text variant="caption">
                  This replaces the original audio and keeps its title and
                  album. A format change may affect its library ID and playlist
                  references.
                </Text>
              )}
              {(submitError || playbackError) && (
                <Text accessibilityRole="alert" className="text-primary">
                  {submitError ?? playbackError}
                </Text>
              )}
              {job.isError && (
                <Text accessibilityRole="alert" className="text-primary">
                  Could not check replacement status. View the job in ZenSync
                  Activity.
                </Text>
              )}
              {!jobId && (
                <Button
                  disabled={!selected || waitingForPlayback}
                  loading={replace.isPending}
                  onPress={() => {
                    if (!selected || waitingForPlayback || replace.isPending)
                      return;
                    stop();
                    replace.mutate(selected);
                  }}
                >
                  Replace
                </Button>
              )}
            </View>
          ),
        }}
      />
      <MiniPlayer />
    </SafeAreaView>
  );
}
