import type { PlaylistDetail } from '@cove/core';
import { offlineStore } from '../../platform/offline-store';

export async function savePlaylistSnapshot(
  account: string,
  playlist: PlaylistDetail,
) {
  // A local cache failure must not turn a successful server write into a retry.
  await offlineStore
    .savePlaylist(account, {
      id: playlist.id,
      name: playlist.name,
      ids: playlist.entry.map((song) => song.id),
    })
    .catch(() => undefined);
}
