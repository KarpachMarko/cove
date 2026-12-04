import { createContext, useContext, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListEnd, ListPlus, ListStart } from 'lucide-react-native';
import type { Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Artwork } from '../../components/ui/artwork';
import { Text } from '../../components/ui/text';
import { colors } from '../../theme/tokens';
import { usePlaybackActions } from './playback-provider';
import { AddToPlaylist } from '../playlists/add-to-playlist';

type SongActionTarget = { song: Song; excludePlaylistId?: string };
const SongActions = createContext<((target: SongActionTarget) => void) | null>(
  null,
);
const queueActions = [
  { position: 'next', label: 'Play next', Icon: ListStart },
  { position: 'last', label: 'Play last', Icon: ListEnd },
] as const;

export function SongActionsProvider({ children }: PropsWithChildren) {
  const [target, setTarget] = useState<SongActionTarget>();
  const [choosingPlaylist, setChoosingPlaylist] = useState(false);
  const song = target?.song;
  const { library } = useServices();
  const { enqueue } = usePlaybackActions();
  const close = () => {
    setTarget(undefined);
    setChoosingPlaylist(false);
  };
  return (
    <SongActions.Provider value={setTarget}>
      {children}
      <Modal
        transparent
        animationType="slide"
        visible={Boolean(song)}
        onRequestClose={close}
      >
        <View className="flex-1 justify-end">
          <Pressable
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Dismiss song actions"
            className="absolute inset-0 bg-black/40"
          />
          {song && (
            <SafeAreaView
              accessibilityViewIsModal
              edges={['bottom', 'left', 'right']}
              className="rounded-t-3xl border-t border-line bg-background px-5 pt-4"
            >
              <View className="gap-3 pb-3">
                <View className="h-1 w-9 self-center rounded-full bg-line" />
                <View className="flex-row items-center gap-3 border-b border-line pb-4">
                  <Artwork uri={library.artwork(song.coverArt, 160)} />
                  <View className="flex-1">
                    <Text
                      variant="label"
                      accessibilityRole="header"
                      numberOfLines={1}
                    >
                      {song.title}
                    </Text>
                    <Text variant="caption" numberOfLines={1}>
                      {song.artist}
                    </Text>
                  </View>
                </View>
                {choosingPlaylist ? (
                  <AddToPlaylist
                    song={song}
                    excludePlaylistId={target?.excludePlaylistId}
                    onAdded={close}
                  />
                ) : (
                  <View>
                    {queueActions.map(({ position, label, Icon }) => (
                      <Pressable
                        key={position}
                        onPress={() => {
                          close();
                          enqueue(song, position);
                        }}
                        className="min-h-12 flex-row items-center gap-3 rounded-xl px-2 active:bg-secondary"
                        accessibilityRole="button"
                      >
                        <Icon size={22} color={colors.primary} />
                        <Text>{label}</Text>
                      </Pressable>
                    ))}
                    <Pressable
                      onPress={() => setChoosingPlaylist(true)}
                      className="min-h-12 flex-row items-center gap-3 rounded-xl px-2 active:bg-secondary"
                      accessibilityRole="button"
                    >
                      <ListPlus size={22} color={colors.primary} />
                      <Text>Add to playlist</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </SafeAreaView>
          )}
        </View>
      </Modal>
    </SongActions.Provider>
  );
}

export function useSongActions() {
  const open = useContext(SongActions);
  if (!open) throw new Error('SongActionsProvider is missing.');
  return open;
}
