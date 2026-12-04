import { useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Playlist, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Button } from '../../components/ui/button';
import { Loading } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { usePlaylists } from '../library/queries';
import { usePlaylistPosition } from './playlist-position-settings';

export function AddToPlaylist({
  song,
  excludePlaylistId,
  onAdded,
}: {
  song: Song;
  excludePlaylistId?: string;
  onAdded: () => void;
}) {
  const { library } = useServices();
  const cache = useQueryClient();
  const playlists = usePlaylists();
  const preference = usePlaylistPosition();
  const [selected, setSelected] = useState<Playlist>();
  const add = useMutation({
    scope: { id: 'library-playlist-write' },
    networkMode: 'always',
    mutationFn: ({
      playlist,
      position,
    }: {
      playlist: Playlist;
      position: 'top' | 'bottom';
    }) => library.addPlaylistSong(playlist.id, song.id, position),
    onSuccess: (_, { playlist }) => {
      void cache.invalidateQueries({
        queryKey: ['library', 'playlist', playlist.id],
      });
      void cache.invalidateQueries({ queryKey: ['library', 'playlists'] });
      AccessibilityInfo.announceForAccessibility(`Added to ${playlist.name}`);
    },
  });
  const position = preference.data;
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
      <Text variant="heading" accessibilityRole="header">
        {selected ? `Add to ${selected.name}` : 'Add to playlist'}
      </Text>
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
      ) : selected ? (
        <>
          <Button
            loading={add.isPending && add.variables?.position === 'top'}
            disabled={add.isPending}
            variant="secondary"
            onPress={() => submit(selected, 'top')}
          >
            Add to top
          </Button>
          <Button
            loading={add.isPending && add.variables?.position === 'bottom'}
            disabled={add.isPending}
            variant="secondary"
            onPress={() => submit(selected, 'bottom')}
          >
            Add to bottom
          </Button>
          <Button
            disabled={add.isPending}
            variant="ghost"
            onPress={() => {
              add.reset();
              setSelected(undefined);
            }}
          >
            Choose another playlist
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
              onPress={() => {
                if (position === 'ask') setSelected(playlist);
                else if (position) submit(playlist, position);
              }}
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
