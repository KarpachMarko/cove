import { savePlaylistSnapshot } from '../downloads/playlist-snapshot';
import { useDownloads } from '../downloads/downloads';
import { useBrowse } from '../downloads/offline-library';
import { AccessibilityInfo, Alert, View } from 'react-native';
import { useLayoutEffect, useMemo, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { useNavigation, usePreventRemove } from '@react-navigation/native';
import { SortableList } from '../../components/ui/sortable-list';
import { rowDropPosition } from '../../components/ui/sortable-list-layout';
import { DragHandle } from '../../components/ui/drag-handle';
import { moveItem, songSchema } from '@cove/core';
import type { PlaylistDetail, Song } from '@cove/core';
import { useServices, useSession } from '../../app/session';
import {
  usePlaybackActions,
  usePlaybackBusy,
} from '../playback/playback-provider';
import { TrackRow } from '../playback/track-row';
import { Check, Download, X } from 'lucide-react-native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { Button, IconButton } from '../../components/ui/button';
import { colors } from '../../theme/tokens';
import { Text } from '../../components/ui/text';
import {
  Loading,
  Notice,
  PageHeading,
  Screen,
} from '../../components/ui/screen';
const playlistRowHeight = 72;
const playlistEntryKey = (entry: { key: string }) => entry.key;
function renderPreview(entry: { song: Song }) {
  return <TrackRow song={entry.song} />;
}

export function PlaylistScreen({ id }: { id: string }) {
  const { browse, prefix, options, offline, library } = useBrowse();
  // Keep the editor mounted while a draft is open, including during network loss.
  const [editing, setEditing] = useState(false);
  const local = offline && !editing;
  const { session } = useSession();
  const query = useQuery({
    ...(local ? options : {}),
    queryKey: [...(local ? prefix : ['library']), 'playlist', id],
    queryFn: async ({ signal }) => {
      const result = await (local ? browse : library).playlist(id, signal);
      if (!offline && !signal.aborted)
        await savePlaylistSnapshot(session!.accountId!, result);
      return result;
    },
    staleTime: Infinity,
  });
  if (query.isPending)
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  if (query.isError)
    return (
      <Screen>
        <Notice
          title="Could not load this playlist"
          message={query.error.message}
          retry={() => {
            void query.refetch();
          }}
        />
      </Screen>
    );
  return (
    <PlaylistEditor
      key={local ? prefix.join() : id}
      playlist={query.data}
      setEditing={setEditing}
    />
  );
}
function PlaylistEditor({
  playlist,
  setEditing,
}: {
  playlist: PlaylistDetail;
  setEditing: (editing: boolean) => void;
}) {
  const { library } = useServices();
  const { session } = useSession();
  const {
    batch: { mutate: download, isPending: downloading },
    saved,
  } = useDownloads();
  const { offline } = useBrowse();
  const downloaded = useMemo(
    () => new Set(saved.data?.map((item) => item.song.id)),
    [saved.data],
  );
  const canDownload = useMemo(
    () =>
      !offline &&
      saved.isSuccess &&
      playlist.entry.some((song) => !downloaded.has(song.id)),
    [offline, saved.isSuccess, playlist.entry, downloaded],
  );
  const playback = usePlaybackActions();
  const busy = usePlaybackBusy();
  const cache = useQueryClient();
  const writable =
    !playlist.readonly && playlist.owner === session?.navidrome.username;
  // Occurrence keys retain duplicate songs. Draft changes never write to the playback queue.
  const initial = useMemo(
    () =>
      playlist.entry.map((song, index) => ({
        song,
        key: `${song.id}:${index}`,
        index,
      })),
    [playlist.entry],
  );
  const save = useMutation({
    scope: { id: 'library-playlist-write' },
    mutationFn: async (entries: typeof initial) => {
      await library.savePlaylistOrder(
        playlist.id,
        playlist.entry.map((song) => song.id),
        entries.map((entry) => entry.index),
      );
      await savePlaylistSnapshot(session!.accountId!, {
        ...playlist,
        entry: entries.map((e) => e.song),
      });
      cache.setQueryData(['library', 'playlist', playlist.id], {
        ...playlist,
        entry: entries.map((entry) => entry.song),
      });
      await cache.invalidateQueries({ queryKey: ['library', 'playlists'] });
    },
  });
  const form = useForm({
    defaultValues: { entries: initial },
    validators: {
      onSubmit: z.object({
        entries: z.array(
          z.object({
            key: z.string(),
            index: z.number().int().nonnegative(),
            song: songSchema.extend({
              artist: z.string(),
              album: z.string(),
              duration: z.number(),
            }),
          }),
        ),
      }),
    },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value.entries);
        form.reset({
          entries: value.entries.map((entry, index) => ({ ...entry, index })),
        });
        setEditing(false);
        AccessibilityInfo.announceForAccessibility('Playlist changes saved.');
      } catch {
        /* Retain the draft and expose the retry below. */
      }
    },
  });
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams, 'Playlist'>>();
  const dirty = useStore(form.store, (state) => state.isDirty);
  const submitting = useStore(form.store, (state) => state.isSubmitting);
  const resetSave = save.reset;
  const showEdits = writable && (dirty || submitting);
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View className="flex-row items-center">
          {canDownload && (
            <IconButton
              icon={Download}
              label="Download playlist"
              loading={downloading}
              disabled={downloading}
              onPress={() =>
                download({ songs: playlist.entry, keepExisting: true })
              }
            />
          )}
          {showEdits && (
            <>
              <IconButton
                icon={X}
                label="Discard changes"
                tint={colors.muted}
                disabled={submitting}
                onPress={() => {
                  form.reset();
                  setEditing(false);
                  resetSave();
                }}
              />
              <IconButton
                icon={Check}
                label="Save changes"
                disabled={offline || submitting}
                loading={submitting}
                onPress={() => void form.handleSubmit()}
              />
            </>
          )}
        </View>
      ),
    });
    return () => navigation.setOptions({ headerRight: undefined });
  }, [
    navigation,
    canDownload,
    downloading,
    download,
    playlist.entry,
    showEdits,
    submitting,
    offline,
    form,
    setEditing,
    resetSave,
  ]);

  usePreventRemove(dirty || save.isPending, ({ data }) => {
    if (save.isPending) {
      Alert.alert(
        'Saving playlist',
        'Wait for the save to finish before leaving.',
      );
      return;
    }
    Alert.alert(
      'Discard playlist changes?',
      'Your unsaved playlist changes will be lost.',
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => navigation.dispatch(data.action),
        },
      ],
    );
  });
  return (
    <Screen>
      <form.Field name="entries">
        {(field) => {
          const reorder = (from: number, to: number) => {
            if (!writable || save.isPending) return;
            save.reset();
            const last = field.state.value.length - 1;
            const next = moveItem(field.state.value, from, Math.min(to, last));
            if (
              next.length === initial.length &&
              next.every((entry, index) => entry.index === index)
            ) {
              form.reset();
              setEditing(false);
              return;
            }
            setEditing(true);
            field.handleChange(next);
          };
          return (
            <SortableList
              onDrop={reorder}
              getDropTarget={(from, over) => {
                const to = Math.max(
                  0,
                  Math.min(over, field.state.value.length - 1),
                );
                return from === to
                  ? undefined
                  : { index: to, line: rowDropPosition(from, to) };
              }}
              data={field.state.value}
              keyExtractor={playlistEntryKey}
              rowHeight={playlistRowHeight}
              renderPreview={renderPreview}
              header={
                <>
                  <PageHeading
                    title={playlist.name}
                    subtitle={`${playlist.entry.length} songs · ${writable ? 'Reorder and save your playlist' : 'Read-only playlist'}`}
                  />
                  {offline && writable && (
                    <Text variant="caption" className="px-5 pb-3">
                      Reconnect to save your draft or discard it to view
                      downloaded tracks.
                    </Text>
                  )}
                  <View className="flex-row gap-3 px-5 pb-4">
                    <Button
                      className="flex-1"
                      disabled={
                        !field.state.value.length ||
                        busy ||
                        (offline && writable)
                      }
                      onPress={() =>
                        playback.play(
                          field.state.value.map((entry) => entry.song),
                        )
                      }
                    >
                      Play
                    </Button>
                    <Button
                      className="flex-1"
                      variant="secondary"
                      disabled={
                        !field.state.value.length ||
                        busy ||
                        (offline && writable)
                      }
                      onPress={() =>
                        playback.play(
                          field.state.value.map((entry) => entry.song),
                          0,
                          true,
                        )
                      }
                    >
                      Shuffle
                    </Button>
                  </View>
                  {save.error && (
                    <Text
                      accessibilityRole="alert"
                      className="px-5 pb-4 text-primary"
                    >
                      {save.error.message} Your draft is still here. Tap the
                      checkmark to retry.
                    </Text>
                  )}
                </>
              }
              ListEmptyComponent={<Notice title="This playlist is empty" />}
              renderItem={({ item, index, dragHandleRef }) => (
                <TrackRow
                  song={item.song}
                  excludePlaylistId={
                    dirty || save.isPending ? playlist.id : undefined
                  }
                  onRemoveFromPlaylist={
                    writable && !offline && !save.isPending
                      ? () => {
                          setEditing(true);
                          save.reset();
                          field.handleChange(
                            form.state.values.entries.filter(
                              (entry) => entry.key !== item.key,
                            ),
                          );
                          if (!dirty) void form.handleSubmit();
                        }
                      : undefined
                  }
                  onPlay={() =>
                    playback.play(
                      field.state.value.map((entry) => entry.song),
                      index,
                    )
                  }
                  trailing={
                    writable && !offline && !save.isPending ? (
                      <DragHandle
                        title={item.song.title}
                        dragHandleRef={dragHandleRef}
                        index={index}
                        count={field.state.value.length}
                        move={reorder}
                      />
                    ) : undefined
                  }
                />
              )}
            />
          );
        }}
      </form.Field>
    </Screen>
  );
}
