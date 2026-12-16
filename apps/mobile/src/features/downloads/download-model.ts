import { z } from 'zod';
import { songSchema } from '@cove/core';

export const downloadQualitySchema = z.enum(['original', 'high', 'data-saver']);
export type DownloadQuality = z.infer<typeof downloadQualitySchema>;
export const downloadSchema = z.object({
  song: songSchema,
  quality: downloadQualitySchema,
  file: z
    .string()
    .regex(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|aac|flac|ogg|wav|m4a)$/,
    ),
  bytes: z.number().positive(),
});
export type Download = z.infer<typeof downloadSchema>;
export const downloadReplacementSchema = z.object({
  id: z.string(),
  providerKey: z.string(),
  song: songSchema,
});
export type DownloadReplacement = z.infer<typeof downloadReplacementSchema>;
export type Transfer = {
  song: z.infer<typeof songSchema>;
  bytes: number;
  total?: number;
  resumeQuality?: DownloadQuality;
  blockedByNetwork?: boolean;
  lowSpace?: boolean;
  state: 'queued' | 'downloading' | 'failed';
};

const storageUnits = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
const storageNumber = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

export function formatDownloadSize(bytes: number) {
  let value = bytes;
  let unit = 0;
  while (value >= 999.95 && unit < storageUnits.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${storageNumber.format(value)} ${storageUnits[unit]}`;
}

// Fail closed for HTML, JSON (including HTTP-200 Subsonic errors), and unknown containers.
export function audioExtension(bytes: Uint8Array): string | undefined {
  const tag = (start: number, end: number) =>
    String.fromCharCode(...bytes.slice(start, end));
  if (tag(0, 3) === 'ID3') return 'mp3';
  if (tag(0, 4) === 'fLaC') return 'flac';
  if (tag(0, 4) === 'OggS') return 'ogg';
  if (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WAVE') return 'wav';
  if (tag(4, 8) === 'ftyp') return 'm4a';
  if (bytes[0] === 0xff && ((bytes[1] ?? 0) & 0xe0) === 0xe0) {
    return ((bytes[1] ?? 0) & 0x16) === 0x10 ? 'aac' : 'mp3';
  }
  return undefined;
}
export function isAudioHeader(bytes: Uint8Array): boolean {
  return audioExtension(bytes) !== undefined;
}

export const savedPlaylistSchema = z.object({
  id: z.string(),
  name: z.string(),
  ids: z.array(z.string()),
});
export type SavedPlaylist = z.infer<typeof savedPlaylistSchema>;
