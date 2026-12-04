import * as SecureStore from 'expo-secure-store';
import { playlistPositionSchema } from '../features/playlists/playlist-position';
import type { PlaylistPosition } from '../features/playlists/playlist-position';

const key = 'cove.playlist-position.v1';

export const playlistPositionStorage = {
  async load(): Promise<PlaylistPosition> {
    return (
      playlistPositionSchema.safeParse(await SecureStore.getItemAsync(key))
        .data ?? 'bottom'
    );
  },
  save(position: PlaylistPosition) {
    return SecureStore.setItemAsync(key, position, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },
};
