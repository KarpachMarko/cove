import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import {
  playbackCheckpointSchema,
  type PlaybackCheckpoint,
} from '../features/playback/playback-checkpoint';

const cleared = new Set<string>();
let writes = Promise.resolve();

async function files(scope: string) {
  const id = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    scope,
  );
  return {
    saved: new File(Paths.document, `playback-${id}.json`),
    pending: new File(Paths.document, `playback-${id}.tmp`),
  };
}

export const playbackStorage = {
  async load(scope: string): Promise<PlaybackCheckpoint | undefined> {
    try {
      const { saved, pending } = await files(scope);
      if (cleared.has(scope)) return;
      const available = saved.exists ? saved : pending;
      if (!available.exists) return;
      return playbackCheckpointSchema.safeParse(
        JSON.parse(await available.text()),
      ).data;
    } catch {
      return undefined;
    }
  },
  save(scope: string, checkpoint: PlaybackCheckpoint) {
    writes = writes
      .then(async () => {
        if (cleared.has(scope)) return;
        const { saved, pending } = await files(scope);
        await pending.write(JSON.stringify(checkpoint));
        await pending.move(saved, { overwrite: true });
      })
      .catch(() => undefined);
  },
  async clear(scope: string) {
    cleared.add(scope);
    await writes;
    const { saved, pending } = await files(scope);
    if (saved.exists) saved.delete();
    if (pending.exists) pending.delete();
  },
};
