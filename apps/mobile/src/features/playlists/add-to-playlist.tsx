import * as Crypto from 'expo-crypto';
import { acquisitionOptions } from '../search/acquisition';
import { ensurePlaylistSong, resolveRecording } from './provider-playlist';
import { useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Playlist, ProviderTrack, QueueSong, Song } from '@cove/core';
import { useServices, useSession } from '../../app/session';
import { savePlaylistSnapshot } from '../downloads/playlist-snapshot';
import { Pressable } from '../../components/ui/pressable';
import type { PlaylistPosition } from './playlist-position';
import { Button } from '../../components/ui/button';
import { Loading } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { usePlaylists } from '../library/queries';
import { usePlaylistPosition } from './playlist-position-settings';

export function AddToPlaylist({
  songs,
  providerTrack,
  excludePlaylistId,
  onAdded,
}: {
  songs: readonly QueueSong[];
  providerTrack?: ProviderTrack;
  excludePlaylistId?: string;
  onAdded: () => void;
}) {
  const { library, providers, providerKey } = useServices();
  const { session } = useSession();
  const cache = useQueryClient();
  const playlists = usePlaylists();
  const preference = usePlaylistPosition();
  const [override, setOverride] = useState<PlaylistPosition>();
  const [progress, setProgress] = useState('');
  const acquisition = useMutation(
    acquisitionOptions(
      cache,
      providers,
      providerKey,
      providerTrack?.target ?? '',
    ),
  );
  type Selection = { playlist: Playlist; position: PlaylistPosition };
  const write = useMutation({
    scope: { id: 'library-playlist-write' },
    networkMode: 'always',
    mutationFn: ({
      playlist,
      position,
      recording,
    }: Selection & { recording?: Song }) =>
      recording
        ? ensurePlaylistSong(library, playlist.id, recording.id, position)
        : library.addPlaylistSongs(
            playlist.id,
            songs.map((song) => song.id),
            position,
          ),
    onSuccess: (_, { playlist }) => {
      const queryKey = ['library', 'playlist', playlist.id];
      void cache
        .fetchQuery({
          queryKey,
          staleTime: 0,
          queryFn: ({ signal }) => library.playlist(playlist.id, signal),
        })
        .then((result) => savePlaylistSnapshot(session!.accountId!, result))
        .catch(() => undefined);
      void cache.invalidateQueries({ queryKey: ['library', 'playlists'] });
      AccessibilityInfo.announceForAccessibility(`Added to ${playlist.name}`);
    },
  });
  const add = useMutation({
    networkMode: 'always',
    mutationFn: async (selection: Selection) => {
      let recording: Song | undefined;
      if (providerTrack) {
        recording = songs[0]?.providerPlayback
          ? await resolveRecording({
              cache,
              library,
              providers,
              providerKey,
              track: providerTrack,
              request: () => acquisition.mutateAsync(Crypto.randomUUID()),
              progress: setProgress,
            })
          : songs[0];
        setProgress('Adding to playlist…');
      }
      await write.mutateAsync({ ...selection, recording });
    },
  });
  const position = override ?? preference.data ?? 'bottom';
  const writable =
    playlists.data?.filter(
      (playlist) =>
        !playlist.readonly &&
        playlist.owner === library.connection.username &&
        playlist.id !== excludePlaylistId,
    ) ?? [];
  function submit(playlist: Playlist, position: 'top' | 'bottom') {
    add.mutate({ playlist, position }, { onSuccess: onAdded });
  }

  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="heading" accessibilityRole="header">
          Add to playlist
        </Text>
        <View
          accessibilityRole="tablist"
          accessibilityLabel="Playlist placement"
          className="flex-row rounded-xl bg-secondary p-1"
        >
          {(['top', 'bottom'] as const).map((value) => (
            <Pressable
              key={value}
              accessibilityRole="tab"
              accessibilityState={{
                selected: position === value,
                disabled: add.isPending,
              }}
              disabled={add.isPending}
              onPress={() => setOverride(value)}
              className={`min-h-9 justify-center rounded-lg px-3 ${position === value ? 'bg-surface' : ''}`}
            >
              <Text
                variant="caption"
                className={
                  position === value ? 'font-semibold text-primary' : ''
                }
              >
                {value === 'top' ? 'Top' : 'Bottom'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>
      {providerTrack && add.isPending && (
        <Text variant="caption" accessibilityLiveRegion="polite">
          {progress}
        </Text>
      )}
      {playlists.isPending || preference.isPending ? (
        <Loading />
      ) : playlists.isError || preference.isError ? (
        <>
          <Text accessibilityRole="alert">
            Could not load playlists or placement settings.
          </Text>
          <Button
            variant="ghost"
            onPress={() => {
              if (playlists.isError) void playlists.refetch();
              if (preference.isError) void preference.refetch();
            }}
          >
            Retry
          </Button>
        </>
      ) : writable.length ? (
        <ScrollView className="max-h-72" keyboardShouldPersistTaps="handled">
          {writable.map((playlist) => (
            <Button
              key={playlist.id}
              variant="ghost"
              loading={
                add.isPending && add.variables?.playlist.id === playlist.id
              }
              disabled={add.isPending}
              onPress={() => submit(playlist, position)}
            >
              {playlist.name}
            </Button>
          ))}
        </ScrollView>
      ) : (
        <Text variant="caption">
          {excludePlaylistId
            ? 'Save or discard your draft to add songs to this playlist.'
            : 'No editable playlists.'}
        </Text>
      )}
      {add.error && (
        <>
          <Text accessibilityRole="alert" className="text-primary">
            {progress && providerTrack ? progress + ' ' : ''}
            {add.error.message}
          </Text>
          {providerTrack && add.variables && (
            <Button
              variant="ghost"
              onPress={() =>
                submit(add.variables.playlist, add.variables.position)
              }
            >
              Retry
            </Button>
          )}
        </>
      )}
    </View>
  );
}
