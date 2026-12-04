import { useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Playlist, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Pressable } from '../../components/ui/pressable';
import type { PlaylistPosition } from './playlist-position';
import { Button } from '../../components/ui/button';
import { Loading } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { usePlaylists } from '../library/queries';
import { usePlaylistPosition } from './playlist-position-settings';

export function AddToPlaylist({
  songs,
  excludePlaylistId,
  onAdded,
}: {
  songs: readonly Song[];
  excludePlaylistId?: string;
  onAdded: () => void;
}) {
  const { library } = useServices();
  const cache = useQueryClient();
  const playlists = usePlaylists();
  const preference = usePlaylistPosition();
  const [override, setOverride] = useState<PlaylistPosition>();
  const add = useMutation({
    scope: { id: 'library-playlist-write' },
    networkMode: 'always',
    mutationFn: ({
      playlist,
      position,
    }: {
      playlist: Playlist;
      position: 'top' | 'bottom';
    }) =>
      library.addPlaylistSongs(
        playlist.id,
        songs.map((song) => song.id),
        position,
      ),
    onSuccess: (_, { playlist }) => {
      void cache.invalidateQueries({
        queryKey: ['library', 'playlist', playlist.id],
      });
      void cache.invalidateQueries({ queryKey: ['library', 'playlists'] });
      AccessibilityInfo.announceForAccessibility(`Added to ${playlist.name}`);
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
        <Text accessibilityRole="alert" className="text-primary">
          {add.error.message}
        </Text>
      )}
    </View>
  );
}
