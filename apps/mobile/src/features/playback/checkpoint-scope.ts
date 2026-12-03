import type { Session } from '@cove/core';

export function playbackScope(connection: Session['navidrome']) {
  return JSON.stringify([connection.url, connection.username, connection.salt]);
}
