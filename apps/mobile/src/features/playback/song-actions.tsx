import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import { Platform, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  AudioLines,
  Download,
  Trash2,
  ListEnd,
  ListPlus,
  ListStart,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type { Album, ProviderTrack, QueueSong, Song } from '@cove/core';
import { useServices } from '../../app/session';
import { ActionDrawer } from '../../components/ui/action-drawer';
import { Pressable } from '../../components/ui/pressable';
import { Artwork } from '../../components/ui/artwork';
import { Loading, Notice } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { usePlaybackActions } from './playback-provider';
import { useDownloads } from '../downloads/downloads';
import {
  ProviderRequestButton,
  useProviderRequest,
} from '../search/provider-request';
import { DeleteLibraryMedia } from '../library/delete-library-media';
import { AddToPlaylist } from '../playlists/add-to-playlist';

type ActionTarget =
  | {
      song: QueueSong;
      excludePlaylistId?: string;
      onRemoveFromPlaylist?: () => void;
    }
  | { album: Album };
type ActionPanel = 'actions' | 'playlist' | 'delete';
const Actions = createContext<((target: ActionTarget) => void) | null>(null);
const queueActions = [
  { position: 'next', label: 'Play next', icon: ListStart },
  { position: 'last', label: 'Add to queue', icon: ListEnd },
] as const;

function Action({
  label,
  icon: Icon,
  onPress,
}: {
  label: string;
  icon: LucideIcon;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      className="min-h-12 flex-row items-center gap-3 rounded-xl px-2"
      accessibilityRole="button"
    >
      <Icon size={22} color={colors.primary} />
      <Text>{label}</Text>
    </Pressable>
  );
}

function ProviderSongRequest({ track }: { track: ProviderTrack }) {
  const request = useProviderRequest(track);
  return (
    <View className="flex-row items-center gap-2 px-2">
      <ProviderRequestButton request={request} />
      <Text>
        {request.error?.message ??
          (request.submitted ? 'Request submitted' : 'Add to library')}
      </Text>
    </View>
  );
}

const MediaActions = memo(function MediaActions({
  target,
  close,
  onReplaceSong,
  panel,
  setPanel,
}: {
  panel: ActionPanel;
  setPanel: (panel: ActionPanel) => void;
  target: ActionTarget;
  close: (afterClose?: () => void) => void;
  onReplaceSong: (song: Song) => void;
}) {
  const { library, providers } = useServices();
  const { enqueue, artwork } = usePlaybackActions();
  const downloads = useDownloads();
  const song = 'song' in target ? target.song : undefined;
  const album = 'album' in target ? target.album : undefined;
  const albumId = album?.id;
  const details = useQuery({
    queryKey: ['library', 'album', albumId],
    queryFn: ({ signal }) => library.album(albumId!, signal),
    enabled: Boolean(albumId),
  });
  const songs = song ? [song] : (details.data?.song ?? []);
  const provider = song?.providerPlayback?.track;
  const downloaded =
    song && downloads.saved.data?.some((copy) => copy.song.id === song.id);
  const transfer =
    song && downloads.transfers.find((item) => item.song.id === song.id);
  const transferring = transfer && transfer.state !== 'failed';
  return (
    <>
      <View className="flex-row items-center gap-3 border-b border-line pb-4">
        <Artwork
          uri={
            song ? artwork(song, 160) : library.artwork(album?.coverArt, 160)
          }
        />
        <View className="flex-1">
          <Text variant="label" accessibilityRole="header" numberOfLines={1}>
            {song?.title ?? album?.name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {song?.artist ?? album?.artist}
          </Text>
        </View>
      </View>
      {album && details.isPending ? (
        <Loading />
      ) : album && details.isError ? (
        <Notice
          title="Could not load album tracks"
          retry={() => {
            void details.refetch();
          }}
        />
      ) : !songs.length ? (
        <Notice title="This album has no tracks" />
      ) : panel === 'delete' ? (
        <DeleteLibraryMedia
          songs={songs}
          album={Boolean(album)}
          onBack={() => setPanel('actions')}
          onDone={close}
        />
      ) : panel === 'playlist' ? (
        <AddToPlaylist
          songs={songs}
          excludePlaylistId={
            'song' in target ? target.excludePlaylistId : undefined
          }
          onAdded={close}
        />
      ) : (
        <View>
          {'song' in target && target.onRemoveFromPlaylist && (
            <Action
              icon={Trash2}
              label="Remove from playlist"
              onPress={() => {
                target.onRemoveFromPlaylist?.();
                close();
              }}
            />
          )}
          {!provider && (
            <Action
              icon={Download}
              label={
                album
                  ? 'Download album'
                  : transferring
                    ? 'Cancel download'
                    : downloaded
                      ? 'Replace download'
                      : 'Download'
              }
              onPress={() => {
                if (song) {
                  if (transferring) downloads.cancel(song.id);
                  else downloads.download.mutate(song);
                } else downloads.batch.mutate({ songs, keepExisting: true });
                close();
              }}
            />
          )}
          {song && !provider && downloaded && (
            <Action
              icon={Trash2}
              label="Remove download"
              onPress={() => {
                downloads.remove.mutate(song.id);
                close();
              }}
            />
          )}
          {provider?.readable !== false &&
            queueActions.map(({ position, ...action }) => (
              <Action
                key={position}
                {...action}
                label={song && position === 'last' ? 'Play last' : action.label}
                onPress={() => {
                  enqueue(songs, position);
                  close();
                }}
              />
            ))}
          {provider ? (
            <ProviderSongRequest key={provider.target} track={provider} />
          ) : (
            <Action
              icon={ListPlus}
              label="Add to playlist"
              onPress={() => setPanel('playlist')}
            />
          )}
          {song && !provider && providers && (
            <Action
              icon={AudioLines}
              label="Replace song"
              onPress={() => close(() => onReplaceSong(song))}
            />
          )}
          {!provider && providers && (
            <Action
              icon={Trash2}
              label={
                album ? 'Delete album from library' : 'Delete song from library'
              }
              onPress={() => setPanel('delete')}
            />
          )}
        </View>
      )}
    </>
  );
});

export function SongActionsProvider({
  children,
  onReplaceSong,
  currentSong,
}: PropsWithChildren<{
  onReplaceSong: (song: Song) => void;
  currentSong?: QueueSong;
}>) {
  const [target, setTarget] = useState<ActionTarget>();
  const [panel, setPanel] = useState<ActionPanel>('actions');
  const close = useCallback(() => {
    setTarget(undefined);
    setPanel('actions');
  }, []);
  const android = Platform.OS === 'android';
  const prepared = useMemo(
    () => (android && currentSong ? { song: currentSong } : undefined),
    [android, currentSong],
  );
  const open = useCallback(
    (next: ActionTarget) => {
      if (
        prepared &&
        'song' in next &&
        next.song === prepared.song &&
        !next.excludePlaylistId &&
        !next.onRemoveFromPlaylist
      ) {
        setTarget(prepared);
      } else {
        setTarget(next);
      }
    },
    [prepared],
  );
  const content = target ?? prepared;
  return (
    <Actions.Provider value={open}>
      {android ? (
        <View
          className="flex-1"
          importantForAccessibility={target ? 'no-hide-descendants' : 'auto'}
        >
          {children}
        </View>
      ) : (
        children
      )}
      {content && (
        <ActionDrawer
          visible={Boolean(target)}
          onClose={close}
          label={'album' in content ? 'album actions' : 'song actions'}
        >
          {(dismiss) => (
            <MediaActions
              target={content}
              panel={panel}
              setPanel={setPanel}
              close={dismiss}
              onReplaceSong={onReplaceSong}
            />
          )}
        </ActionDrawer>
      )}
    </Actions.Provider>
  );
}

export function useSongActions() {
  const open = useContext(Actions);
  if (!open) throw new Error('SongActionsProvider is missing.');
  return open;
}
