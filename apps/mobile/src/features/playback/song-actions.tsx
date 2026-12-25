import { useBrowse } from '../downloads/offline-library';
import { useTrackArtists } from '../search/track-artists';
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useMemo,
  useState,
} from 'react';
import type { PropsWithChildren } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import { StackActions, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParams } from '../../app/navigation-types';
import { MediaLabel, useMediaLinks } from '../library/media-links';
import { mediaHeading } from '../library/media-navigation';
import { useQuery } from '@tanstack/react-query';
import {
  AudioLines,
  Download,
  Trash2,
  ListEnd,
  ListPlus,
  ListStart,
  Play,
  Search,
  Shuffle,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import type {
  Album,
  Artist,
  ProviderAlbum,
  ProviderTrack,
  QueueSong,
} from '@cove/core';

import { ActionDrawer } from '../../components/ui/action-drawer';
import { Pressable } from '../../components/ui/pressable';
import { Artwork } from '../../components/ui/artwork';
import { Loading, Notice } from '../../components/ui/screen';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { useProviderAlbum } from '../search/provider-catalog';
import { playable, providerQueue } from '../search/provider-playback';
import { providerSong, usePlaybackActions } from './playback-provider';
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
      providerTrack?: ProviderTrack;
      excludePlaylistId?: string;
      onRemoveFromPlaylist?: () => void;
    }
  | { artist: Artist }
  | { album: Album }
  | { providerAlbum: ProviderAlbum };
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

function ProviderAlbumActions({
  album,
  close,
}: {
  album: ProviderAlbum;
  close: () => void;
}) {
  const { catalog, rows, matching } = useProviderAlbum(album);
  const { play, enqueue } = usePlaybackActions();
  if (catalog.isError)
    return (
      <Notice
        title="Could not load album tracks"
        message={catalog.error.message}
        retry={() => {
          void catalog.refetch();
        }}
      />
    );
  if (catalog.isPending || matching) return <Loading />;
  if (!rows.some(playable))
    return <Notice title="No playable songs on this album" />;

  function run(action: 'play' | 'shuffle' | 'next' | 'last') {
    const { songs } = providerQueue(rows, providerSong);
    if (action === 'play' || action === 'shuffle')
      play(songs, 0, action === 'shuffle');
    else enqueue(songs, action);
    close();
  }
  return (
    <View>
      <Action icon={Play} label="Play album" onPress={() => run('play')} />
      <Action icon={Shuffle} label="Shuffle" onPress={() => run('shuffle')} />
      {queueActions.map(({ position, ...action }) => (
        <Action key={position} {...action} onPress={() => run(position)} />
      ))}
    </View>
  );
}

const MediaActions = memo(function MediaActions({
  target,
  close,
  onNavigate,
  panel,
  setPanel,
}: {
  panel: ActionPanel;
  setPanel: (panel: ActionPanel) => void;
  target: ActionTarget;
  close: (afterClose?: () => void) => void;
  onNavigate: () => void;
}) {
  const { library, providers, browse, prefix, options, offline } = useBrowse();
  const { enqueue, artwork } = usePlaybackActions();
  const downloads = useDownloads();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParams>>();
  const links = useMediaLinks();
  const artist = 'artist' in target ? target.artist : undefined;
  const song = 'song' in target ? target.song : undefined;
  const album = 'album' in target ? target.album : undefined;
  const providerAlbum =
    'providerAlbum' in target ? target.providerAlbum : undefined;
  const albumId = album?.id;
  const details = useQuery({
    ...options,
    queryKey: [...prefix, 'album', albumId],
    queryFn: ({ signal }) => browse.album(albumId!, signal),
    enabled: Boolean(albumId),
  });
  const songs = song ? [song] : (details.data?.song ?? []);
  const provider = song?.providerPlayback?.track;
  const track =
    'song' in target ? (target.providerTrack ?? provider) : undefined;
  const artists = useTrackArtists(track);
  const {
    title,
    artist: artistName,
    titleLink,
    artistLink,
    query,
  } = mediaHeading(target, links, details.data?.artistId);
  function navigate(action: () => void) {
    return () =>
      close(() => {
        onNavigate();
        action();
      });
  }
  const downloaded =
    song && downloads.saved.data?.some((copy) => copy.song.id === song.id);
  const transfer =
    song && downloads.transfers.find((item) => item.song.id === song.id);
  const transferring = transfer && transfer.state !== 'failed';
  const content = artist ? (
    offline ? (
      <Notice title="Connect to search providers" />
    ) : null
  ) : offline &&
    (providerAlbum ||
      provider ||
      (song && !downloaded) ||
      panel !== 'actions') ? (
    <Notice title="Connect to use this action" />
  ) : providerAlbum ? (
    <ProviderAlbumActions album={providerAlbum} close={close} />
  ) : album && details.isPending ? (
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
      onDone={() => close()}
    />
  ) : panel === 'playlist' ? (
    <AddToPlaylist
      songs={songs}
      providerTrack={track}
      excludePlaylistId={
        'song' in target ? target.excludePlaylistId : undefined
      }
      onAdded={() => close()}
    />
  ) : (
    <>
      {!offline && 'song' in target && target.onRemoveFromPlaylist && (
        <Action
          icon={Trash2}
          label="Remove from playlist"
          onPress={() => {
            target.onRemoveFromPlaylist?.();
            close();
          }}
        />
      )}
      {!offline && !provider && (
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
      {provider && (
        <ProviderSongRequest key={provider.target} track={provider} />
      )}
      {offline ? (
        <Text variant="caption">Connect to download or edit your library.</Text>
      ) : (
        <Action
          icon={ListPlus}
          label="Add to playlist"
          onPress={() => setPanel('playlist')}
        />
      )}
      {song && !offline && !provider && providers && (
        <Action
          icon={AudioLines}
          label="Replace song"
          onPress={navigate(() => navigation.navigate('ReplaceSong', { song }))}
        />
      )}
      {!offline && !provider && providers && (
        <Action
          icon={Trash2}
          label={
            album ? 'Delete album from library' : 'Delete song from library'
          }
          onPress={() => setPanel('delete')}
        />
      )}
    </>
  );
  return (
    <>
      <View className="flex-row items-center gap-3 border-b border-line pb-4">
        <Artwork
          uri={
            song
              ? artwork(song, 160)
              : providerAlbum
                ? providerAlbum.artwork
                : library.artwork(album?.coverArt ?? artist?.coverArt, 160)
          }
        />
        <View className="flex-1">
          <MediaLabel
            variant="label"
            numberOfLines={1}
            className="py-1"
            onPress={titleLink && navigate(titleLink)}
          >
            {title}
          </MediaLabel>
          {artistName && (
            <MediaLabel
              variant="caption"
              numberOfLines={2}
              className={artistLink ? 'py-1 text-primary' : 'py-1'}
              onPress={artistLink && navigate(artistLink)}
            >
              {artists ?? artistName}
            </MediaLabel>
          )}
        </View>
      </View>
      {panel === 'actions' ? (
        <ScrollView
          className="shrink grow-0"
          keyboardShouldPersistTaps="handled"
        >
          {!offline && !!query && (
            <Action
              icon={Search}
              label="Search providers"
              onPress={navigate(() =>
                navigation.dispatch(
                  StackActions.push('ProviderSearch', { query }),
                ),
              )}
            />
          )}
          {content}
        </ScrollView>
      ) : (
        content
      )}
    </>
  );
});

export function SongActionsProvider({
  children,
  onNavigate,
  currentSong,
}: PropsWithChildren<{
  onNavigate: () => void;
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
        !next.providerTrack &&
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
          label={
            'song' in content
              ? 'song actions'
              : 'artist' in content
                ? 'artist actions'
                : 'album actions'
          }
        >
          {(dismiss) => (
            <MediaActions
              target={content}
              panel={panel}
              setPanel={setPanel}
              close={dismiss}
              onNavigate={onNavigate}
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
