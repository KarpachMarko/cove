import type { PlaylistPosition } from '../features/playlists/playlist-position';

async function unsupported(): Promise<never> {
  throw new Error(
    'Playlist settings storage is only configured for iOS and Android.',
  );
}

export const playlistPositionStorage: {
  load(): Promise<PlaylistPosition>;
  save(position: PlaylistPosition): Promise<void>;
} = { load: unsupported, save: unsupported };
