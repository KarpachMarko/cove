import type { DownloadOptions } from './offline-store';
import {
  downloadPreferencesSchema,
  type DownloadPreferences,
} from '../features/downloads/download-preferences';
import * as Crypto from 'expo-crypto';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import {
  deleteAsync,
  getInfoAsync,
  readDirectoryAsync,
} from 'expo-file-system/legacy';
import { fetch } from 'expo/fetch';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { songSchema, type Song } from '@cove/core';
import {
  savedPlaylistSchema,
  type SavedPlaylist,
  audioExtension,
  downloadSchema,
  downloadReplacementSchema,
  downloadQualitySchema,
  isAudioHeader,
} from '../features/downloads/download-model';
import type {
  Download,
  DownloadQuality,
  DownloadReplacement,
  Transfer,
} from '../features/downloads/download-model';

const root = new Directory(Paths.document, 'cove-offline');
const covers = new Map<string, string>();
const fetchingCovers = new Map<
  string,
  { controller: AbortController; work: Promise<void> }
>();
const copies = new Map<string, Download>();
const listeners = new Map<
  string,
  Set<(song: Song, previousId: string) => void>
>();
const jobs = new Map<
  string,
  { controller: AbortController; transfer: Transfer; done?: Promise<void> }
>();
const closed = new Set<string>();
const retired = new Map<string, Set<string>>();
function retire(account: string, file: string) {
  const files = retired.get(account) ?? new Set<string>();
  files.add(file);
  retired.set(account, files);
}
const key = (account: string, song: string) => JSON.stringify([account, song]);
const fileFor = (file: string) => new File(root, file);
const reserve = 100 * 1024 * 1024;
const pending = new Map<string, Promise<void>>();
const downloadLimit = 3;
let activeDownloads = 0;
const waiting: (() => void)[] = [];

function scheduleDownload(signal: AbortSignal, run: () => Promise<void>) {
  if (signal.aborted) return run();
  return new Promise<void>((resolve, reject) => {
    const cancelQueued = () => {
      const index = waiting.indexOf(start);
      if (index < 0) return;
      waiting.splice(index, 1);
      // The cancelled job still removes its persisted attempt.
      run().then(resolve, reject);
    };
    const start = () => {
      signal.removeEventListener('abort', cancelQueued);
      activeDownloads++;
      void run()
        .then(resolve, reject)
        .finally(() => {
          activeDownloads--;
          waiting.shift()?.();
        });
    };
    if (activeDownloads < downloadLimit) start();
    else {
      waiting.push(start);
      signal.addEventListener('abort', cancelQueued, { once: true });
    }
  });
}
async function initialize() {
  copies.clear();
  root.create({ intermediates: true, idempotent: true });
  const db = await openDatabaseAsync('index-v1.db', {}, root.uri);
  await db.execAsync(
    'PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS downloads (account TEXT NOT NULL, song TEXT NOT NULL, manifest TEXT NOT NULL, PRIMARY KEY(account, song)); CREATE TABLE IF NOT EXISTS attempts (account TEXT NOT NULL, song TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(account, song)); CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS download_replacements (account TEXT NOT NULL, id TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(account, id)); CREATE TABLE IF NOT EXISTS offline_playlists (account TEXT NOT NULL, id TEXT NOT NULL, metadata TEXT NOT NULL, PRIMARY KEY(account,id)); CREATE TABLE IF NOT EXISTS covers (account TEXT NOT NULL, id TEXT NOT NULL, file TEXT NOT NULL, PRIMARY KEY(account,id)); PRAGMA user_version = 1;',
  );
  for (const row of await db.getAllAsync<{
    account: string;
    song: string;
    metadata: string;
  }>('SELECT * FROM attempts')) {
    try {
      const raw = JSON.parse(row.metadata) as unknown;
      const song = songSchema.parse(raw);
      const resumeQuality = downloadQualitySchema.safeParse(
        raw && typeof raw === 'object' && 'resumeQuality' in raw
          ? raw.resumeQuality
          : undefined,
      ).data;
      const id = key(row.account, row.song);
      if (!jobs.has(id))
        jobs.set(id, {
          controller: new AbortController(),
          transfer: { song, bytes: 0, state: 'failed', resumeQuality },
        });
    } catch {
      await db.runAsync(
        'DELETE FROM attempts WHERE account = ? AND song = ?',
        row.account,
        row.song,
      );
    }
  }
  const downloads = await db.getAllAsync<{
    account: string;
    song: string;
    manifest: string;
  }>('SELECT * FROM downloads');
  const live = new Set<string>();
  const checkBatchSize = 32;
  for (let start = 0; start < downloads.length; start += checkBatchSize) {
    const checked = await Promise.all(
      downloads.slice(start, start + checkBatchSize).map(async (row) => {
        let raw: unknown;
        try {
          raw = JSON.parse(row.manifest);
        } catch {
          raw = undefined;
        }
        const parsed = downloadSchema.safeParse(raw);
        if (parsed.success) {
          const { file, bytes } = parsed.data;
          const info = await getInfoAsync(fileFor(file).uri);
          if (info.exists && !info.isDirectory && info.size === bytes)
            return { row, copy: parsed.data };
        }
        return { row, copy: undefined };
      }),
    );
    for (const { row, copy } of checked) {
      if (copy) {
        copies.set(key(row.account, row.song), copy);
        live.add(copy.file);
      } else {
        await db.runAsync(
          'DELETE FROM downloads WHERE account = ? AND song = ?',
          row.account,
          row.song,
        );
      }
    }
  }
  const usedCovers = new Set<string>();
  for (const [k, copy] of copies) {
    if (copy.song.coverArt)
      usedCovers.add(key((JSON.parse(k) as string[])[0]!, copy.song.coverArt));
  }
  for (const { account, id, file } of await db.getAllAsync<{
    account: string;
    id: string;
    file: string;
  }>('SELECT * FROM covers')) {
    if (!usedCovers.has(key(account, id))) {
      await db.runAsync(
        'DELETE FROM covers WHERE account = ? AND id = ?',
        account,
        id,
      );
      continue;
    }
    if (/^[0-9a-f-]{36}\.(jpg|png)$/.test(file) && fileFor(file).exists) {
      covers.set(key(account, id), file);
      live.add(file);
    }
  }
  // Reclaim interrupted files and copies removed during the previous session.
  for (const name of await readDirectoryAsync(root.uri)) {
    if (name.startsWith('index-v1.db') || live.has(name)) continue;
    const uri = fileFor(name).uri;
    const info = await getInfoAsync(uri);
    if (info.exists && !info.isDirectory) await deleteAsync(uri);
  }
  return db;
}
let databasePromise: Promise<SQLiteDatabase> | undefined;
function database() {
  return (databasePromise ??= initialize().catch((error) => {
    databasePromise = undefined;
    throw error;
  }));
}

async function forgetAttempt(account: string, song: string) {
  const db = await database();
  if (!jobs.has(key(account, song)))
    await db.runAsync(
      'DELETE FROM attempts WHERE account = ? AND song = ?',
      account,
      song,
    );
}

async function saveCover(
  account: string,
  id: string,
  url: string,
  signal: AbortSignal,
) {
  const k = key(account, id);
  if (covers.has(k) || closed.has(account) || signal.aborted) return;
  const active = fetchingCovers.get(k);
  if (active) return active.work;
  const controller = new AbortController();
  const work = (async () => {
    const cancel = () => controller.abort();
    signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 15000);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        redirect: 'error',
      });
      const limit = 2 * 1024 * 1024;
      if (
        response.status !== 200 ||
        response.redirected ||
        !response.body ||
        Number(response.headers.get('content-length')) > limit
      )
        return;
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > limit) return;
          chunks.push(value);
        }
      } finally {
        await reader.cancel().catch(() => undefined);
      }
      if (
        size < 8 ||
        signal.aborted ||
        closed.has(account) ||
        Paths.availableDiskSpace < reserve + size
      )
        return;
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const ext =
        bytes[0] === 255 && bytes[1] === 216
          ? 'jpg'
          : bytes[0] === 137 &&
              bytes[1] === 80 &&
              bytes[2] === 78 &&
              bytes[3] === 71
            ? 'png'
            : undefined;
      if (!ext) return;
      const file = fileFor(Crypto.randomUUID() + '.' + ext);
      file.create();
      try {
        const handle = file.open(FileMode.WriteOnly);
        try {
          await handle.writeBytes(bytes);
        } finally {
          handle.close();
        }
        const db = await database();
        if (signal.aborted || closed.has(account)) {
          file.delete();
          return;
        }
        await db.runAsync(
          'INSERT OR REPLACE INTO covers VALUES (?,?,?)',
          account,
          id,
          file.name,
        );
        covers.set(k, file.name);
      } catch {
        if (file.exists) file.delete();
      }
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
    }
  })().finally(() => fetchingCovers.delete(k));
  fetchingCovers.set(k, { controller, work });
  return work;
}

export const offlineStore = {
  saveCover,
  artwork(account: string, id?: string) {
    const file = id && covers.get(key(account, id));
    return file ? fileFor(file).uri : undefined;
  },
  async playlists(account: string) {
    const rows = await (
      await database()
    ).getAllAsync<{ metadata: string }>(
      'SELECT metadata FROM offline_playlists WHERE account = ?',
      account,
    );
    return rows.flatMap((row) => {
      try {
        return [savedPlaylistSchema.parse(JSON.parse(row.metadata))];
      } catch {
        return [];
      }
    });
  },
  async savePlaylist(account: string, playlist: SavedPlaylist) {
    const db = await database();
    if (!closed.has(account))
      await db.runAsync(
        'INSERT OR REPLACE INTO offline_playlists VALUES (?,?,?)',
        account,
        playlist.id,
        JSON.stringify(playlist),
      );
  },
  async ready(): Promise<void> {
    await database();
  },
  async list(account: string): Promise<Download[]> {
    // Initialization reconciles disk state. Downloads and removals update the
    // index directly, and playback still checks the individual file it opens.
    await database();
    return [...copies.entries()]
      .filter(([id]) => (JSON.parse(id) as string[])[0] === account)
      .map(([, copy]) => copy);
  },
  transfers(account: string): Transfer[] {
    return [...jobs.entries()]
      .filter(([id]) => (JSON.parse(id) as string[])[0] === account)
      .map(([, job]) => ({ ...job.transfer }));
  },
  transfer(account: string, song: string): Transfer | undefined {
    return jobs.get(key(account, song))?.transfer;
  },
  localCopy(account: string, song: string) {
    const copy = copies.get(key(account, song));
    if (!copy) return undefined;
    const file = fileFor(copy.file);
    if (file.exists && file.size === copy.bytes) return { uri: file.uri, copy };
  },
  localUri(account: string, song: string): string | undefined {
    return this.localCopy(account, song)?.uri;
  },
  subscribe(
    account: string,
    listener: (song: Song, previousId: string) => void,
  ) {
    const accountListeners =
      listeners.get(account) ?? new Set<typeof listener>();
    accountListeners.add(listener);
    listeners.set(account, accountListeners);
    return () => {
      accountListeners.delete(listener);
      if (!accountListeners.size) listeners.delete(account);
    };
  },
  async replacements(account: string): Promise<DownloadReplacement[]> {
    const rows = await (
      await database()
    ).getAllAsync<{ metadata: string }>(
      'SELECT metadata FROM download_replacements WHERE account = ?',
      account,
    );
    return rows.map(({ metadata }) =>
      downloadReplacementSchema.parse(JSON.parse(metadata)),
    );
  },
  async saveReplacement(account: string, replacement: DownloadReplacement) {
    const db = await database();
    if (!closed.has(account))
      await db.runAsync(
        'INSERT OR REPLACE INTO download_replacements VALUES (?, ?, ?)',
        account,
        replacement.id,
        JSON.stringify(replacement),
      );
  },
  async removeReplacement(account: string, id: string) {
    await (
      await database()
    ).runAsync(
      'DELETE FROM download_replacements WHERE account = ? AND id = ?',
      account,
      id,
    );
  },
  download(
    account: string,
    song: Song,
    quality: DownloadQuality,
    url: string,
    options?: DownloadOptions,
  ): Promise<void> {
    if (
      options?.signal?.aborted ||
      closed.has(account) ||
      (options?.keepExisting && this.localCopy(account, song.id))
    )
      return Promise.resolve();
    const id = key(account, song.id);
    const original = options?.replaces;
    const previousId = original?.id ?? song.id;
    const previousKey = key(account, previousId);
    if (original && copies.get(previousKey)?.file !== original.file)
      return Promise.resolve();
    const previousTransfer =
      previousKey !== id ? pending.get(previousKey) : undefined;
    if (previousTransfer)
      return previousTransfer.then(() =>
        this.download(account, song, quality, url, options),
      );
    const existing = jobs.get(id);
    if (
      existing &&
      existing.transfer.state !== 'failed' &&
      !existing.controller.signal.aborted
    )
      return original
        ? existing.done!.then(() =>
            this.download(account, song, quality, url, options),
          )
        : existing.done!;
    const preceding = pending.get(id);
    const controller = new AbortController();
    const job = {
      controller,
      transfer: { song, bytes: 0, state: 'queued' } as Transfer,
      done: undefined as Promise<void> | undefined,
    };
    const cancel = () =>
      controller.abort(
        options?.signal?.reason === 'expired' ? 'expired' : 'cancelled',
      );
    options?.signal?.addEventListener('abort', cancel, { once: true });
    jobs.set(id, job);
    const register = async () => {
      const db = await database();
      if (!closed.has(account) && !controller.signal.aborted)
        await db.runAsync(
          'INSERT OR REPLACE INTO attempts VALUES (?, ?, ?)',
          account,
          song.id,
          JSON.stringify({
            ...song,
            resumeQuality: options?.recoverable ? quality : undefined,
          }),
        );
      return db;
    };
    // Finish old same-song writes before replacing its attempt or media.
    const registration = (
      preceding ? preceding.then(register) : register()
    ).catch(() => undefined);
    const run = async () => {
      const db = await registration;
      if (controller.signal.aborted || closed.has(account)) return;
      if (!db) {
        job.transfer.state = 'failed';
        return;
      }
      const file = Crypto.randomUUID();
      const partial = new File(root, `${file}.part`);
      let published: File | undefined;
      let timer: ReturnType<typeof setTimeout>;
      const watch = () => {
        clearTimeout(timer);
        timer = setTimeout(() => controller.abort('timeout'), 60_000);
      };
      let lowSpace = false;
      const requireSpace = (bytes = 0) => {
        if (bytes + reserve > Paths.availableDiskSpace) {
          lowSpace = true;
          throw new Error('space');
        }
      };
      let stopWatching: (() => void) | undefined;
      try {
        stopWatching = await options?.watchNetwork?.(() =>
          controller.abort('network'),
        );
        if (controller.signal.aborted) throw new Error('interrupted');
        watch();
        job.transfer.state = 'downloading';
        requireSpace();
        const freshUrl = `${url}${url.includes('?') ? '&' : '?'}_coveDownload=${file}`;
        const response = await fetch(freshUrl, {
          signal: controller.signal,
          redirect: 'error',
          headers: { 'Cache-Control': 'no-cache, no-store' },
        });
        if (response.status !== 200 || response.redirected || !response.body)
          throw new Error('response');
        const total =
          Number(response.headers.get('content-length')) || undefined;
        job.transfer.total = total;
        const checkQuota = (size: number) => {
          if (options?.maxBytes !== undefined && size > options.maxBytes) {
            controller.abort('cancelled');
            throw new Error('Source limit reached');
          }
        };
        checkQuota(total ?? 0);
        requireSpace(total);
        partial.create();
        const handle = partial.open(FileMode.WriteOnly);
        const reader = response.body.getReader();
        let header = new Uint8Array(0);
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            watch();
            if (controller.signal.aborted || closed.has(account))
              throw new Error('cancelled');
            checkQuota(job.transfer.bytes + value.length);
            requireSpace(value.length);
            if (header.length < 16) {
              header = new Uint8Array([
                ...header,
                ...value.slice(0, 16 - header.length),
              ]);
              if (header.length >= 16 && !isAudioHeader(header))
                throw new Error('format');
            }
            await handle.writeBytes(value);
            job.transfer.bytes += value.length;
          }
        } finally {
          handle.close();
          await reader.cancel().catch(() => undefined);
        }
        if (
          controller.signal.aborted ||
          closed.has(account) ||
          !isAudioHeader(header) ||
          job.transfer.bytes < 16 ||
          (total && total !== job.transfer.bytes)
        )
          throw new Error('incomplete');
        published = fileFor(`${file}.${audioExtension(header)}`);
        await partial.move(published);
        if (controller.signal.aborted || closed.has(account))
          throw new Error('cancelled');
        const copy: Download = {
          song,
          quality,
          file: published.name,
          bytes: job.transfer.bytes,
        };
        const previous = copies.get(id);
        if (original) {
          const replaced = await db.runAsync(
            "UPDATE OR REPLACE downloads SET song = ?, manifest = ? WHERE account = ? AND song = ? AND json_extract(manifest, '$.file') = ?",
            song.id,
            JSON.stringify(copy),
            account,
            previousId,
            original.file,
          );
          if (!replaced.changes) {
            controller.abort('cancelled');
            throw new Error('Offline copy changed');
          }
          copies.delete(previousKey);
          retire(account, original.file);
        } else {
          await db.runAsync(
            'INSERT OR REPLACE INTO downloads VALUES (?, ?, ?)',
            account,
            song.id,
            JSON.stringify(copy),
          );
        }
        if (previous) retire(account, previous.file);
        copies.set(id, copy);
        await db
          .runAsync(
            'DELETE FROM attempts WHERE account = ? AND song = ?',
            account,
            song.id,
          )
          .catch(() => undefined);
        if (jobs.get(id) === job) jobs.delete(id);
        if (song.coverArt && options?.artwork)
          await saveCover(
            account,
            song.coverArt,
            options.artwork,
            controller.signal,
          ).catch(() => undefined);
      } catch {
        controller.abort();
        if (partial.exists) partial.delete();
        if (published?.exists) published.delete();
        if (controller.signal.reason !== 'cancelled' && !closed.has(account)) {
          job.transfer.state = 'failed';
          if (lowSpace) job.transfer.lowSpace = true;
          if (controller.signal.reason === 'network')
            job.transfer.blockedByNetwork = true;
        }
        // Never expose fetch errors: native errors may include the authenticated URL.
      } finally {
        stopWatching?.();
        clearTimeout(timer!);
      }
      if (published && copies.get(id)?.file === published.name) {
        for (const listener of listeners.get(account) ?? [])
          listener(song, previousId);
      }
    };
    const start = () => scheduleDownload(controller.signal, run);
    const work = preceding ? preceding.then(start) : start();
    const done = work
      .catch(() => {
        job.transfer.state = 'failed';
      })
      .finally(async () => {
        options?.signal?.removeEventListener('abort', cancel);
        if (controller.signal.reason === 'cancelled' || closed.has(account)) {
          if (jobs.get(id) === job) jobs.delete(id);
          if (!jobs.has(id))
            await forgetAttempt(account, song.id).catch(() => undefined);
        }
        if (pending.get(id) === done) pending.delete(id);
      });
    job.done = done;
    pending.set(id, done);
    return done;
  },
  cancel(account: string, song: string) {
    const id = key(account, song);
    jobs.get(id)?.controller.abort('cancelled');
    jobs.delete(id);
    if (!pending.has(id))
      void forgetAttempt(account, song).catch(() => undefined);
  },
  async remove(account: string, song: string) {
    const running = pending.get(key(account, song));
    this.cancel(account, song);
    await running?.catch(() => undefined);
    const db = await database();
    await db.runAsync(
      'DELETE FROM downloads WHERE account = ? AND song = ?',
      account,
      song,
    );
    const previous = copies.get(key(account, song));
    if (previous) retire(account, previous.file);
    copies.delete(key(account, song));
    // Reclaim on next launch so already loaded native queue items remain readable.
  },
  open(account: string) {
    closed.delete(account);
  },
  async close(account: string) {
    closed.add(account);
    for (const [id, job] of jobs)
      if ((JSON.parse(id) as string[])[0] === account)
        job.controller.abort('cancelled');
    const stopping: Promise<void>[] = [];
    for (const [id, cover] of fetchingCovers) {
      if ((JSON.parse(id) as string[])[0] !== account) continue;
      cover.controller.abort();
      stopping.push(cover.work);
    }
    for (const [id, done] of pending)
      if ((JSON.parse(id) as string[])[0] === account) stopping.push(done);
    await Promise.allSettled(stopping);
  },
  async clear(account: string) {
    await this.close(account);
    const db = await database();
    for (const [id, copy] of copies)
      if ((JSON.parse(id) as string[])[0] === account) {
        if (fileFor(copy.file).exists) fileFor(copy.file).delete();
        copies.delete(id);
      }
    for (const file of retired.get(account) ?? [])
      if (fileFor(file).exists) fileFor(file).delete();
    retired.delete(account);
    for (const [k, file] of covers) {
      if ((JSON.parse(k) as string[])[0] !== account) continue;
      if (fileFor(file).exists) fileFor(file).delete();
      covers.delete(k);
    }
    await db.runAsync('DELETE FROM covers WHERE account = ?', account);
    await db.runAsync(
      'DELETE FROM offline_playlists WHERE account = ?',
      account,
    );
    await db.runAsync('DELETE FROM downloads WHERE account = ?', account);
    await db.runAsync('DELETE FROM attempts WHERE account = ?', account);
    await db.runAsync(
      'DELETE FROM download_replacements WHERE account = ?',
      account,
    );
    await db.runAsync(
      'DELETE FROM settings WHERE key = ?',
      `downloads:${account}`,
    );
    for (const [id] of jobs)
      if ((JSON.parse(id) as string[])[0] === account) jobs.delete(id);
  },
  async preferences(account: string): Promise<DownloadPreferences> {
    const row = await (
      await database()
    ).getFirstAsync<{ value: string }>(
      'SELECT value FROM settings WHERE key = ?',
      `downloads:${account}`,
    );
    return downloadPreferencesSchema.parse(row ? JSON.parse(row.value) : {});
  },
  async savePreferences(account: string, preferences: DownloadPreferences) {
    const db = await database();
    if (closed.has(account)) return;
    await db.runAsync(
      'INSERT OR REPLACE INTO settings VALUES (?, ?)',
      `downloads:${account}`,
      JSON.stringify(preferences),
    );
  },
  async quality(): Promise<DownloadQuality> {
    const row = await (
      await database()
    ).getFirstAsync<{ value: string }>(
      "SELECT value FROM settings WHERE key = 'quality'",
    );
    return downloadQualitySchema.safeParse(row?.value).data ?? 'original';
  },
  async saveQuality(quality: DownloadQuality) {
    await (
      await database()
    ).runAsync(
      "INSERT OR REPLACE INTO settings VALUES ('quality', ?)",
      quality,
    );
  },
};
