import { z } from 'zod';
import { repeatModeSchema } from './queue-modes';
import { providerNameSchema, songSchema } from '@cove/core';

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
                provider: providerNameSchema,
                title: z.string(),
                artist: z.string(),
                contributors: z.array(z.string()).optional(),
                album: z.string(),
                duration: z.number(),
                artwork: z.string().optional(),
                discNumber: z.number().optional(),
                trackNumber: z.number().optional(),
                isrc: z.string().optional(),
                readable: z.boolean().optional(),
                albumTarget: z.string().optional(),
                artistTarget: z.string().optional(),
              }),
              sessionId: z.string(),
            })
            .optional(),
        }),
      )
      .nonempty(),
    index: z.number().int().nonnegative(),
    seconds: z.number().nonnegative(),
    repeat: repeatModeSchema.optional(),
    originalOrder: z.array(z.number().int().nonnegative()).optional(),
  })
  .refine(
    ({ songs, index, originalOrder }) =>
      index < songs.length &&
      (!originalOrder ||
        (originalOrder.length === songs.length &&
          new Set(originalOrder).size === songs.length &&
          originalOrder.every((position) => position < songs.length))),
  );

export type PlaybackCheckpoint = z.infer<typeof playbackCheckpointSchema>;

type CheckpointFile = {
  exists: boolean;
  text: () => Promise<string>;
};

export async function readPlaybackCheckpoint(
  saved: CheckpointFile,
  pending: CheckpointFile,
): Promise<PlaybackCheckpoint | undefined> {
  // A completed move removes the temporary file. If it remains, the last
  // write was interrupted and may already contain the newer, complete queue.
  for (const file of [pending, saved]) {
    try {
      if (!file.exists) continue;
      const parsed = playbackCheckpointSchema.safeParse(
        JSON.parse(await file.text()),
      );
      if (parsed.success) return parsed.data;
    } catch {
      // A partial write must not hide the last committed checkpoint.
    }
  }
}
