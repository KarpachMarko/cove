import { useTrackArtists } from '../search/track-artists';
import type { ComponentRef } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Pause, Play } from 'lucide-react-native';
import { libraryMatch } from '@cove/core';
import type { LyricsLine } from '@cove/core';
import { useBrowse } from '../downloads/offline-library';
import { Button, IconButton } from '../../components/ui/button';
import { Pressable } from '../../components/ui/pressable';
import { Loading, Notice, Screen } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import {
  usePlaybackActions,
  usePlaybackQueue,
  usePlaybackStatus,
  usePlaybackSummary,
} from './playback-provider';

export function LyricsScreen({ onBack }: { onBack: () => void }) {
  const { current } = usePlaybackQueue();
  const { library, offline } = useBrowse();
  const { toggle } = usePlaybackActions();
  const { playing } = usePlaybackSummary();
  const provider = current?.providerPlayback?.track;
  const artists = useTrackArtists(provider);
  const query = useQuery({
    queryKey: ['library', 'lyrics', current?.id],
    enabled: Boolean(current),
    staleTime: 30 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: async ({ signal }) => {
      if (!current) return [];
      if (!provider) return library.lyrics(current, signal);
      const search = await library.search(provider.title, 0, signal);
      const match = libraryMatch(provider, search.song);
      return match ? library.lyrics(match, signal) : [];
    },
  });
  return (
    <Screen>
      <View className="flex-row items-center gap-2 px-2">
        <IconButton
          icon={ChevronLeft}
          tint={colors.foreground}
          label="Back to player"
          onPress={onBack}
        />
        <View className="flex-1">
          <Text variant="heading" accessibilityRole="header">
            Lyrics
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {current?.title} · {artists ?? current?.artist}
          </Text>
        </View>
        <IconButton
          icon={playing ? Pause : Play}
          label={playing ? 'Pause' : 'Play'}
          onPress={toggle}
        />
      </View>
      {offline && !query.data ? (
        <Notice title="Connect to load lyrics" />
      ) : query.isPending ? (
        <Loading />
      ) : query.isError ? (
        <Notice
          title="Could not load lyrics"
          retry={() => {
            void query.refetch();
          }}
        />
      ) : query.data.length ? (
        <LyricsLines key={current?.id} lines={query.data} />
      ) : (
        <Notice
          title="No lyrics available"
          message={
            provider
              ? 'Lyrics are available for matching tracks in your Navidrome library.'
              : undefined
          }
        />
      )}
    </Screen>
  );
}

function LyricsLines({ lines }: { lines: LyricsLine[] }) {
  const { currentTime, loaded } = usePlaybackStatus();
  const { seek } = usePlaybackActions();
  const synced = lines.some((line) => line.seconds !== undefined);
  let index = -1;
  if (synced && loaded) {
    for (let i = lines.length - 1; i >= 0; i--) {
      const seconds = lines[i]?.seconds;
      if (seconds !== undefined && seconds <= currentTime) {
        index = i;
        break;
      }
    }
  }
  const [following, setFollowing] = useState(true);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const positions = useRef(new Map<number, number>());
  const follow = useCallback((y?: number) => {
    if (y !== undefined)
      scroll.current?.scrollTo({ y: Math.max(0, y - 64), animated: true });
  }, []);
  useEffect(() => {
    if (following) follow(positions.current.get(index));
  }, [follow, following, index]);

  return (
    <View className="flex-1">
      {synced && !following && (
        <View className="items-end px-5 pt-1">
          <Button variant="ghost" onPress={() => setFollowing(true)}>
            Follow playback
          </Button>
        </View>
      )}
      <ScrollView
        ref={scroll}
        onScrollBeginDrag={() => {
          if (synced) setFollowing(false);
        }}
        contentContainerClassName="gap-1 px-5 pb-24 pt-4"
      >
        {lines.map(({ text, seconds }, lineIndex) => (
          <View
            key={lineIndex}
            onLayout={({ nativeEvent }) => {
              const y = nativeEvent.layout.y;
              positions.current.set(lineIndex, y);
              if (following && lineIndex === index) follow(y);
            }}
          >
            {seconds === undefined ? (
              <Text className="py-2 text-xl leading-7">{text || ' '}</Text>
            ) : (
              <Pressable
                className="rounded-lg py-2"
                accessibilityRole="button"
                accessibilityState={{ selected: lineIndex === index }}
                disabled={!loaded}
                onPress={() => {
                  seek(seconds);
                  setFollowing(true);
                }}
              >
                <Text
                  className={`text-xl leading-7 ${lineIndex === index ? 'font-bold text-primary' : 'text-muted'}`}
                >
                  {text || ' '}
                </Text>
              </Pressable>
            )}
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
