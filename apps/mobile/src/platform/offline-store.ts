import type { DownloadPreferences } from '../features/downloads/download-preferences';
import type { Song } from '@cove/core';
import type {
  Download,
  DownloadQuality,
  Transfer,
} from '../features/downloads/download-model';
export type DownloadOptions = {
  signal?: AbortSignal;
  keepExisting?: boolean;
  watchNetwork?: (block: () => void) => Promise<() => void>;
};
const unsupported = async (): Promise<never> => {
  throw new Error('Offline downloads require Android or iOS.');
};
export const offlineStore: {
  list(account: string): Promise<Download[]>;
  transfers(account: string): Transfer[];
  transfer(account: string, song: string): Transfer | undefined;
  localCopy(
    account: string,
    song: string,
  ): { uri: string; copy: Download } | undefined;
  localUri(account: string, song: string): string | undefined;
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
  list: unsupported,
  transfers: () => [],
  transfer: () => undefined,
  localCopy: () => undefined,
  localUri: () => undefined,
  download: unsupported,
  remove: unsupported,
  clear: unsupported,
  cancel: () => {},
  preferences: unsupported,
  savePreferences: unsupported,
  quality: unsupported,
  saveQuality: unsupported,
};
