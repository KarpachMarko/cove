import { z } from 'zod';

export const downloadSourceSchema = z.object({
  kind: z.enum(['album', 'artist', 'playlist']),
  id: z.string().min(1),
  name: z.string(),
  limit: z.number().int().positive().optional(),
});
export type DownloadSource = z.infer<typeof downloadSourceSchema>;
export const downloadNetworkSchema = z.enum(['wifi', 'any']);
export const downloadPreferencesSchema = z.object({
  network: downloadNetworkSchema.default('wifi'),
  all: z.boolean().default(false),
  sources: z.array(downloadSourceSchema).default([]),
});
export type DownloadPreferences = z.infer<typeof downloadPreferencesSchema>;
export const downloadSourceKey = ({ kind, id }: DownloadSource) =>
  `${kind}:${id}`;
