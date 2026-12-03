import { z } from 'zod';
import { songSchema } from '@cove/core';

export const playbackCheckpointSchema = z
  .object({
    version: z.literal(1),
    providerKey: z.string(),
    songs: z
      .array(
        songSchema.extend({
          providerPlayback: z
            .object({
              track: z.object({
                target: z.string(),
                provider: z.enum(['deezer', 'lossless']),
                title: z.string(),
                artist: z.string(),
                album: z.string(),
                duration: z.number(),
                artwork: z.string().optional(),
                readable: z.boolean().optional(),
              }),
              sessionId: z.string(),
            })
            .optional(),
        }),
      )
      .nonempty(),
    index: z.number().int().nonnegative(),
    seconds: z.number().nonnegative(),
  })
  .refine(({ songs, index }) => index < songs.length);

export type PlaybackCheckpoint = z.infer<typeof playbackCheckpointSchema>;
