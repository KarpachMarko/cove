import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import {
  mkdtempSync,
  mkdirSync,
  existsSync,
  statSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  rmSync,
  appendFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Song } from '@cove/core';

const state = vi.hoisted(() => ({
  root: '',
  space: 1024 ** 3,
  fetch: vi.fn(),
  fileChecks: vi.fn(),
  db: undefined as DatabaseSync | undefined,
}));
vi.mock('expo-crypto', () => ({ randomUUID }));
vi.mock('expo/fetch', () => ({ fetch: state.fetch }));
vi.mock('expo-file-system/legacy', () => ({
  getInfoAsync: async (uri: string) => {
    state.fileChecks();
    if (!existsSync(uri)) return { exists: false };
    const stat = statSync(uri);
    return {
      exists: true,
      size: stat.size,
      isDirectory: stat.isDirectory(),
    };
  },
  readDirectoryAsync: async (uri: string) => readdirSync(uri),
  deleteAsync: async (uri: string) => unlinkSync(uri),
}));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    execAsync: async (sql: string) => {
      state.db!.exec(sql);
    },
    getAllAsync: async (sql: string, ...args: string[]) =>
      state.db!.prepare(sql).all(...args),
    getFirstAsync: async (sql: string, ...args: string[]) =>
      state.db!.prepare(sql).get(...args),
    runAsync: async (sql: string, ...args: string[]) =>
      state.db!.prepare(sql).run(...args),
  }),
}));
vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(
        ...parts.map((part) => (typeof part === 'string' ? part : part.uri)),
      );
    }
    get name() {
      return basename(this.uri);
    }
    get exists() {
      state.fileChecks();
      return existsSync(this.uri);
    }
    get size() {
      state.fileChecks();
      return statSync(this.uri).size;
    }
    create() {
      writeFileSync(this.uri, '');
    }
    async move(target: File) {
      await Promise.resolve();
      renameSync(this.uri, target.uri);
      this.uri = target.uri;
    }
    delete() {
      unlinkSync(this.uri);
    }
    open() {
      return {
        writeBytes: async (data: Uint8Array) => appendFileSync(this.uri, data),
        close: () => {},
      };
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = join(
        ...parts.map((part) => (typeof part === 'string' ? part : part.uri)),
      );
    }
    create() {
      mkdirSync(this.uri, { recursive: true });
    }
    get exists() {
      return existsSync(this.uri);
    }
    delete() {
      rmSync(this.uri, { recursive: true, force: true });
    }
    list() {
      return readdirSync(this.uri).map((name) => new File(this.uri, name));
    }
  }
  return {
    File,
    Directory,
    FileMode: { WriteOnly: 'w' },
    Paths: {
      get cache() {
        return state.root;
      },
      get document() {
        return state.root;
      },
      get availableDiskSpace() {
        return state.space;
      },
    },
  };
});
const song: Song = {
  id: 'song',
  title: 'Title',
  artist: 'Artist',
  album: 'Album',
  duration: 100,
};
const audio = new TextEncoder().encode('fLaC123456789012345678901234567890');
async function store() {
  return (await import('../../platform/offline-store.native')).offlineStore;
}
function respond(body: Uint8Array = audio, status = 200, length = body.length) {
  state.fetch.mockImplementation(
    async () =>
      new Response(body.slice(), {
        status,
        headers: { 'content-length': String(length) },
      }),
  );
}
beforeEach(() => {
  vi.resetModules();
  state.root = mkdtempSync(join(tmpdir(), 'cove-test-'));
  state.space = 1024 ** 3;
  state.db = new DatabaseSync(':memory:');
  state.fetch.mockReset();
  state.fileChecks.mockClear();
});
afterEach(() => {
  state.db?.close();
  rmSync(state.root, { recursive: true, force: true });
});

describe('offline media lifecycle', () => {
  it('publishes complete audio without persisting the authenticated URL, and restores after restart', async () => {
    respond();
    const first = await store();
    await first.download(
      'account',
      song,
      'original',
      'https://server/stream?token=secret',
    );
    const [copy] = await first.list('account');
    expect(copy?.bytes).toBe(audio.length);
    expect(readFileSync(first.localUri('account', song.id)!)).toEqual(
      Buffer.from(audio),
    );
    expect(state.fetch.mock.calls[0]?.[1]).toMatchObject({ redirect: 'error' });
    expect(
      JSON.stringify(state.db!.prepare('SELECT * FROM downloads').all()),
    ).not.toContain('secret');
    vi.resetModules();
    const second = await store();
    expect(await second.list('account')).toHaveLength(1);
    expect(second.localUri('other-account', song.id)).toBeUndefined();
    expect(state.fetch).toHaveBeenCalledTimes(1);
  });
  it.each([
    '{"subsonic-response":{"status":"failed"}}',
    '<html>Unauthorized</html>',
  ])('rejects HTTP-200 error documents: %s', async (text) => {
    respond(new TextEncoder().encode(text));
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    expect(await media.list('account')).toEqual([]);
    expect(media.transfers('account')[0]?.state).toBe('failed');
    expect(readdirSync(join(state.root, 'cove-offline'))).toEqual([]);
  });
  it('restores failed or interrupted transfers as retryable without storing credentials', async () => {
    respond(new TextEncoder().encode('<html>bad payload</html>'));
    await (
      await store()
    ).download('account', song, 'original', 'https://server?token=secret');
    vi.resetModules();
    const restored = await store();
    await restored.list('account');
    expect(restored.transfers('account')[0]?.state).toBe('failed');
    expect(
      JSON.stringify(state.db!.prepare('SELECT * FROM attempts').all()),
    ).not.toContain('secret');
    respond();
    await restored.download('account', song, 'original', 'https://server');
    expect(await restored.list('account')).toHaveLength(1);
    expect(restored.transfers('account')).toEqual([]);
  });
  it('cancels a transfer mid-file without publishing its partial bytes', async () => {
    state.fetch.mockImplementation(
      async (_url: string, options: { signal: AbortSignal }) =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(audio);
              options.signal.addEventListener(
                'abort',
                () => controller.error(new Error('aborted')),
                { once: true },
              );
            },
          }),
        ),
    );
    const media = await store();
    const running = media.download(
      'account',
      song,
      'original',
      'https://server',
    );
    await vi.waitFor(() =>
      expect(media.transfers('account')[0]?.bytes).toBe(audio.length),
    );
    media.cancel('account', song.id);
    await running;
    expect(await media.list('account')).toEqual([]);
    expect(media.transfers('account')).toEqual([]);
    expect(readdirSync(join(state.root, 'cove-offline'))).toEqual([]);
  });
  it('does not request audio when the download network is blocked', async () => {
    const media = await store();
    const stop = vi.fn();
    await media.download('account', song, 'original', 'https://server', {
      watchNetwork: async (block) => {
        block();
        return stop;
      },
    });
    expect(state.fetch).not.toHaveBeenCalled();
    expect(stop).toHaveBeenCalledOnce();
    expect(media.transfer('account', song.id)).toMatchObject({
      state: 'failed',
      blockedByNetwork: true,
    });
  });
  it('skips an existing copy during an automatic or album download', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    await media.download('account', song, 'high', 'https://server', {
      keepExisting: true,
    });
    expect(state.fetch).toHaveBeenCalledOnce();
    expect(media.localCopy('account', song.id)?.copy.quality).toBe('original');
  });
  it('persists automatic download settings per account and clears them only on explicit deletion', async () => {
    const media = await store();
    expect(await media.preferences('account')).toEqual({
      network: 'wifi',
      all: false,
      sources: [],
    });
    const settings = {
      network: 'any',
      all: true,
      sources: [{ kind: 'album', id: 'album', name: 'Album' }],
    } as const;
    await media.savePreferences('account', {
      ...settings,
      sources: [...settings.sources],
    });
    vi.resetModules();
    const restored = await store();
    expect(await restored.preferences('account')).toEqual(settings);
    expect((await restored.preferences('other')).all).toBe(false);
    await restored.close('account');
    restored.open('account');
    expect(await restored.preferences('account')).toEqual(settings);
    await restored.clear('account');
    expect((await restored.preferences('account')).sources).toEqual([]);
  });
  it('preserves an existing copy when its replacement fails', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    const original = media.localUri('account', song.id);
    respond(audio, 200, audio.length + 100);
    await media.download('account', song, 'high', 'https://server');
    expect(media.localUri('account', song.id)).toBe(original);
    expect((await media.list('account'))[0]?.quality).toBe('original');
  });
  it('uses a fresh stream request and reports the new file after a re-download', async () => {
    respond();
    const media = await store();
    const url = 'https://server/stream?token=secret';
    const listener = vi.fn();
    await media.download('account', song, 'original', url);
    const original = media.localUri('account', song.id)!;
    const unsubscribe = media.subscribe('account', listener);
    const updated = new TextEncoder().encode(
      'fLaCnew-version-0123456789012345',
    );
    respond(updated);
    await media.download('account', song, 'original', url);
    const requests = state.fetch.mock.calls.map(([url]) => new URL(url));
    expect(
      new Set(
        requests.map((request) => request.searchParams.get('_coveDownload')),
      ).size,
    ).toBe(2);
    expect(requests[1]?.searchParams.get('token')).toBe('secret');
    expect(state.fetch.mock.calls[1]?.[1]).toMatchObject({
      headers: { 'Cache-Control': 'no-cache, no-store' },
    });
    expect(readFileSync(media.localUri('account', song.id)!)).toEqual(
      Buffer.from(updated),
    );
    expect(existsSync(original)).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
    expect(listener).toHaveBeenCalledWith(song, song.id);
    unsubscribe();
  });
  it('keeps the original during a failed format change and moves the saved copy to the new ID on success', async () => {
    respond();
    const media = await store();
    const replacement = { ...song, id: 'new-id' };
    await media.download('account', song, 'high', 'https://server');
    const original = media.localCopy('account', song.id)!;
    const options = { replaces: { id: song.id, file: original.copy.file } };
    await media.saveReplacement('account', {
      id: 'job',
      providerKey: 'server',
      song,
    });
    respond(audio, 200, audio.length + 100);
    await media.download(
      'account',
      replacement,
      'high',
      'https://server',
      options,
    );
    expect(media.localUri('account', song.id)).toBe(original.uri);
    expect(media.localUri('account', replacement.id)).toBeUndefined();
    respond();
    await media.download(
      'account',
      replacement,
      'high',
      'https://server',
      options,
    );
    expect(media.localUri('account', song.id)).toBeUndefined();
    expect(existsSync(original.uri)).toBe(true);
    vi.resetModules();
    const restored = await store();
    expect(await restored.list('account')).toMatchObject([
      { song: replacement, quality: 'high' },
    ]);
    expect(await restored.replacements('account')).toEqual([
      { id: 'job', providerKey: 'server', song },
    ]);
    expect(await restored.replacements('other')).toEqual([]);
  });
  it('rejects low-space transfers before requesting media', async () => {
    state.space = 1;
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    expect(state.fetch).not.toHaveBeenCalled();
    expect(media.transfers('account')[0]?.state).toBe('failed');
  });
  it('runs three downloads together and skips a cancelled queued song', async () => {
    const release = new Map<string, () => void>();
    state.fetch.mockImplementation(
      (url: string, { signal }: { signal: AbortSignal }) =>
        new Promise<Response>((resolve, reject) => {
          release.set(url.split('?')[0]!, () =>
            resolve(new Response(audio.slice())),
          );
          signal.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        }),
    );
    const media = await store();
    const tracks = Array.from({ length: 5 }, (_, index) => ({
      ...song,
      id: String(index),
    }));
    const work = tracks.map((track) =>
      media.download(
        'account',
        track,
        'original',
        `https://server/${track.id}`,
      ),
    );

    try {
      await vi.waitFor(() => expect(release.size).toBe(3));
      expect(media.transfers('account').map(({ state }) => state)).toEqual([
        'downloading',
        'downloading',
        'downloading',
        'queued',
        'queued',
      ]);
      media.cancel('account', '3');
      await work[3];
      expect(release.size).toBe(3);
      expect(media.transfer('account', '3')).toBeUndefined();

      release.get('https://server/1')!();
      await vi.waitFor(() =>
        expect(release.has('https://server/4')).toBe(true),
      );
      expect(release.has('https://server/3')).toBe(false);
      for (const complete of release.values()) complete();
      await Promise.all(work);
      expect(
        (await media.list('account')).map(({ song }) => song.id).sort(),
      ).toEqual(['0', '1', '2', '4']);
      expect(state.db!.prepare('SELECT * FROM attempts').all()).toEqual([]);
    } finally {
      for (const track of tracks) media.cancel('account', track.id);
      await Promise.all(work);
    }
  });

  it('waits for a cancelled write before retrying the same song', async () => {
    state.fetch.mockImplementationOnce(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise<Response>((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        }),
    );
    respond();
    const media = await store();
    const first = media.download('account', song, 'original', 'https://server');
    await vi.waitFor(() => expect(state.fetch).toHaveBeenCalledOnce());
    media.cancel('account', song.id);
    const retry = media.download('account', song, 'high', 'https://server');
    await Promise.all([first, retry]);
    expect(media.localCopy('account', song.id)?.copy.quality).toBe('high');
    expect(media.transfers('account')).toEqual([]);
    expect(state.db!.prepare('SELECT * FROM attempts').all()).toEqual([]);
  });

  it('stops work on sign-out and reopens the same files without downloading again', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    const original = media.localUri('account', song.id)!;
    state.fetch.mockImplementationOnce(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise<Response>((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), {
            once: true,
          });
        }),
    );
    const running = media.download(
      'account',
      { ...song, id: 'partial' },
      'high',
      'https://server',
    );
    await vi.waitFor(() => expect(state.fetch).toHaveBeenCalledTimes(2));
    await media.close('account');
    await running;
    expect(media.transfers('account')).toEqual([]);
    await media.download('account', song, 'high', 'https://server');
    expect(state.fetch).toHaveBeenCalledTimes(2);
    expect(existsSync(original)).toBe(true);
    expect(media.localUri('other', song.id)).toBeUndefined();
    media.open('account');
    expect(media.localUri('account', song.id)).toBe(original);
    await media.download(
      'account',
      { ...song, id: 'next' },
      'high',
      'https://server',
    );
    expect(await media.list('account')).toHaveLength(2);
  });
  it('cancels a queued download and clears account files without touching another account', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    await media.download('other', song, 'original', 'https://server');
    const queued = media.download(
      'account',
      { ...song, id: 'queued' },
      'original',
      'https://server',
    );
    media.cancel('account', 'queued');
    await queued;
    await media.clear('account');
    expect(await media.list('account')).toEqual([]);
    expect(await media.list('other')).toHaveLength(1);
    expect(state.fetch).toHaveBeenCalledTimes(2);
  });
  it('keeps removed media available to an already loaded queue and reclaims it on restart', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    const path = media.localUri('account', song.id)!;
    await media.remove('account', song.id);
    expect(media.localUri('account', song.id)).toBeUndefined();
    expect(existsSync(path)).toBe(true);
    vi.resetModules();
    await (await store()).list('account');
    expect(existsSync(path)).toBe(false);
  });
  it('reconciles missing files and interrupted partial writes on restart', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    unlinkSync(media.localUri('account', song.id)!);
    const partial = join(state.root, 'cove-offline', 'interrupted.part');
    writeFileSync(partial, audio);
    vi.resetModules();
    expect(await (await store()).list('account')).toEqual([]);
    expect(existsSync(partial)).toBe(false);
  });

  it('reuses the initialized index for list refreshes and checks individual playback files', async () => {
    respond();
    const media = await store();
    await media.download('account', song, 'original', 'https://server');
    const uri = media.localUri('account', song.id)!;
    vi.resetModules();
    const restored = await store();
    await restored.ready();
    state.fileChecks.mockClear();

    expect(await restored.list('account')).toHaveLength(1);
    expect(await restored.list('account')).toHaveLength(1);
    expect(state.fileChecks).not.toHaveBeenCalled();

    writeFileSync(uri, audio.subarray(0, 16));
    expect(restored.localUri('account', song.id)).toBeUndefined();
    vi.resetModules();
    expect(await (await store()).list('account')).toEqual([]);
  });
});

describe('temporary playback prefetch', () => {
  it('uses completed audio for a rendition and clears it with the queue', async () => {
    const { createStreamPrefetch } =
      await import('../../platform/stream-prefetch.native');
    const cache = createStreamPrefetch();
    const signal = new AbortController().signal;
    respond();
    expect(
      await cache.fetch(
        'song:original',
        'https://server/audio?token=secret',
        signal,
      ),
    ).toBe(true);
    const uri = cache.uri('song:original')!;
    expect(readFileSync(uri)).toEqual(Buffer.from(audio));
    expect(cache.uri('song:high')).toBeUndefined();
    await cache.fetch(
      'song:original',
      'https://server/audio?token=secret',
      signal,
    );
    expect(state.fetch).toHaveBeenCalledOnce();
    cache.clear();
    expect(existsSync(uri)).toBe(false);
  });

  it('rejects a truncated response and removes the partial file', async () => {
    const { createStreamPrefetch } =
      await import('../../platform/stream-prefetch.native');
    const cache = createStreamPrefetch();
    respond(audio, 200, audio.length + 10);
    expect(
      await cache.fetch(
        'song:original',
        'https://server/audio',
        new AbortController().signal,
      ),
    ).toBe(false);
    expect(cache.uri('song:original')).toBeUndefined();
    const root = join(state.root, 'cove-stream-prefetch');
    expect(
      readdirSync(root).flatMap((name) => readdirSync(join(root, name))),
    ).toEqual([]);
  });
  it('forgets cached audio for a refreshed song without removing a file the player may be using', async () => {
    const { createStreamPrefetch } =
      await import('../../platform/stream-prefetch.native');
    const cache = createStreamPrefetch();
    respond();
    const signal = new AbortController().signal;
    await cache.fetch('song:high', 'https://server/audio', signal);
    await cache.fetch('another:high', 'https://server/audio', signal);
    const old = cache.uri('song:high')!;
    cache.forget((key) => key.startsWith('song:'));
    expect(cache.uri('song:high')).toBeUndefined();
    expect(cache.uri('another:high')).toBeDefined();
    expect(existsSync(old)).toBe(true);
    await cache.fetch('song:high', 'https://server/audio', signal);
    expect(cache.uri('song:high')).not.toBe(old);
    cache.clear();
    expect(existsSync(old)).toBe(false);
  });
});

describe('offline catalog persistence', () => {
  it('restores playlists and shared artwork for only the downloading account', async () => {
    const first = await store();
    const snapshot = { id: 'p', name: 'Mix', ids: ['song', 'missing', 'song'] };
    await first.savePlaylist('a', snapshot);
    const jpeg = new Uint8Array([255, 216, 255, 1, 2, 3, 255, 217]);
    state.fetch.mockImplementation(
      async (url: string) => new Response(url.includes('cover') ? jpeg : audio),
    );
    for (const id of ['song', 'other'])
      await first.download(
        'a',
        { ...song, id, coverArt: 'cover' },
        'high',
        'https://server/audio',
        { artwork: 'https://server/cover?token=secret' },
      );
    expect(state.fetch).toHaveBeenCalledTimes(3);
    const uri = first.artwork('a', 'cover')!;
    expect([...readFileSync(uri)]).toEqual([...jpeg]);
    vi.resetModules();
    const restored = await store();
    expect(await restored.playlists('a')).toEqual([snapshot]);
    expect(await restored.playlists('b')).toEqual([]);
    expect(restored.artwork('a', 'cover')).toBe(uri);
    expect(restored.artwork('b', 'cover')).toBeUndefined();
    await restored.clear('a');
    expect(existsSync(uri)).toBe(false);
    expect(await restored.playlists('a')).toEqual([]);
  });
  it('keeps the audio when artwork fails and never publishes files over quota', async () => {
    const media = await store();
    for (const length of [0, audio.length]) {
      respond(audio, 200, length);
      await media.download('a', song, 'high', 'https://server/audio', {
        maxBytes: audio.length - 1,
      });
      expect(await media.list('a')).toEqual([]);
      expect(media.transfers('a')).toEqual([]);
    }
    respond();
    await media.download(
      'a',
      { ...song, coverArt: 'id' },
      'high',
      'https://server/audio',
      { artwork: 'https://server/cover' },
    );
    expect(media.artwork('a', 'id')).toBeUndefined();
    expect(await media.list('a')).toHaveLength(1);
  });
  it('restores manual quality without storing authentication or resuming automatic sources outside their caps', async () => {
    const media = await store();
    respond(audio, 500);
    for (const id of ['manual', 'automatic'])
      await media.download(
        'a',
        { ...song, id },
        'data-saver',
        'https://server/audio?token=secret',
        { recoverable: id === 'manual' },
      );
    vi.resetModules();
    const restarted = await store();
    await restarted.ready();
    expect(restarted.transfer('a', 'manual')?.resumeQuality).toBe('data-saver');
    expect(restarted.transfer('a', 'automatic')?.resumeQuality).toBeUndefined();
    expect(
      JSON.stringify(state.db!.prepare('SELECT * FROM attempts').all()),
    ).not.toContain('secret');
  });
});
