import * as Crypto from 'expo-crypto';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { audioExtension } from '../features/downloads/download-model';
import type { StreamPrefetch } from './stream-prefetch';

const root = new Directory(Paths.cache, 'cove-stream-prefetch');
const MiB = 1024 * 1024;
const trackLimit = 24 * MiB;
const queueLimit = 96 * MiB;
let initialized = false;

export function createStreamPrefetch(): StreamPrefetch {
  let directory = new Directory(root, Crypto.randomUUID());
  let used = 0;
  let inFlight: Promise<void> | undefined;
  let cancelDownload: { key: string; abort: () => void } | undefined;
  const files = new Map<string, File>();
  return {
    uri(key) {
      const file = files.get(key);
      return file?.exists ? file.uri : undefined;
    },
    async fetch(key, url, signal) {
      while (inFlight && !signal.aborted) await inFlight;
      if (signal.aborted || files.get(key)?.exists || used >= queueLimit)
        return false;
      const owner = directory;
      const id = Crypto.randomUUID();
      const partial = new File(owner, `${id}.part`);
      const abort = new AbortController();
      const stop = () => abort.abort();
      cancelDownload = { key, abort: stop };
      signal.addEventListener('abort', stop, { once: true });
      const timer = setTimeout(stop, 25_000);
      const limit = Math.min(trackLimit, queueLimit - used);
      let finish!: () => void;
      inFlight = new Promise<void>((resolve) => {
        finish = resolve;
      });
      let published: File | undefined;
      try {
        if (!initialized) {
          if (root.exists) root.delete();
          initialized = true;
        }
        owner.create({ intermediates: true, idempotent: true });
        const response = await fetch(url, {
          redirect: 'error',
          signal: abort.signal,
        });
        const length = Number(response.headers.get('content-length')) || 0;
        if (response.status !== 200 || !response.body || length > limit)
          return false;
        partial.create();
        const file = partial.open(FileMode.WriteOnly);
        const reader = response.body.getReader();
        let size = 0;
        let header = new Uint8Array(0);
        try {
          while (!abort.signal.aborted) {
            const { done, value } = await reader.read();
            if (done) break;
            size += value.length;
            if (
              size > limit ||
              value.length + 100 * MiB > Paths.availableDiskSpace
            )
              return false;
            if (header.length < 16) {
              header = new Uint8Array([
                ...header,
                ...value.slice(0, 16 - header.length),
              ]);
              if (header.length === 16 && !audioExtension(header)) return false;
            }
            await file.writeBytes(value);
          }
        } finally {
          file.close();
          await reader.cancel().catch(() => undefined);
        }
        const extension = audioExtension(header);
        if (
          !extension ||
          size < 16 ||
          (length && size !== length) ||
          abort.signal.aborted ||
          owner !== directory
        )
          return false;
        published = new File(owner, `${id}.${extension}`);
        await partial.move(published);
        if (abort.signal.aborted || owner !== directory) return false;
        used += size;
        files.set(key, published);
        return true;
      } catch {
        return false;
      } finally {
        clearTimeout(timer);
        signal.removeEventListener('abort', stop);
        stop();
        inFlight = undefined;
        cancelDownload = undefined;
        finish();
        try {
          if (partial.exists && (!published || files.get(key) !== published))
            partial.delete();
          if (published?.exists && files.get(key) !== published)
            published.delete();
        } catch {
          /* The OS or a queue reset can remove the directory first. */
        }
      }
    },
    forget(matches) {
      if (cancelDownload && matches(cancelDownload.key)) cancelDownload.abort();
      // Keep files until the queue is cleared so a loaded player can finish reading them.
      for (const key of files.keys()) if (matches(key)) files.delete(key);
    },
    clear() {
      const previous = directory;
      directory = new Directory(root, Crypto.randomUUID());
      files.clear();
      used = 0;
      try {
        if (previous.exists) previous.delete();
      } catch {
        /* Cache can be reclaimed by the OS. */
      }
    },
  };
}
