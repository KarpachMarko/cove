import type { DownloadPreferences } from '../features/downloads/download-preferences';
import type { Song } from '@cove/core';
import type {
  Download,
  DownloadQuality,
  DownloadReplacement,
  Transfer,
} from '../features/downloads/download-model';
export type DownloadOptions = {
  signal?: AbortSignal;
  keepExisting?: boolean;
  replaces?: { id: string; file: string };
  watchNetwork?: (block: () => void) => Promise<() => void>;
};
const unsupported = async (): Promise<never> => {
  throw new Error('Offline downloads require Android or iOS.');
};
export const offlineStore: {
  ready(): Promise<void>;
  list(account: string): Promise<Download[]>;
  transfers(account: string): Transfer[];
  transfer(account: string, song: string): Transfer | undefined;
  localCopy(
    account: string,
    song: string,
  ): { uri: string; copy: Download } | undefined;
  localUri(account: string, song: string): string | undefined;
  subscribe(
    account: string,
    listener: (song: Song, previousId: string) => void,
  ): () => void;
  replacements(account: string): Promise<DownloadReplacement[]>;
  saveReplacement(
    account: string,
    replacement: DownloadReplacement,
  ): Promise<void>;
  removeReplacement(account: string, id: string): Promise<void>;
  download(
    account: string,
    song: Song,
    quality: DownloadQuality,
    url: string,
    options?: DownloadOptions,
  ): Promise<void>;
  remove(account: string, song: string): Promise<void>;
  clear(account: string): Promise<void>;
  cancel(account: string, song: string): void;
  preferences(account: string): Promise<DownloadPreferences>;
  savePreferences(
    account: string,
    preferences: DownloadPreferences,
  ): Promise<void>;
  quality(): Promise<DownloadQuality>;
  saveQuality(quality: DownloadQuality): Promise<void>;
} = {
  ready: async () => {},
  list: unsupported,
  transfers: () => [],
  transfer: () => undefined,
  localCopy: () => undefined,
  localUri: () => undefined,
  subscribe: () => () => {},
  replacements: async () => [],
  saveReplacement: unsupported,
  removeReplacement: unsupported,
  download: unsupported,
  remove: unsupported,
  clear: unsupported,
  cancel: () => {},
  preferences: unsupported,
  savePreferences: unsupported,
  quality: unsupported,
  saveQuality: unsupported,
};
