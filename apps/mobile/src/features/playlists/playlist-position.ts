import { z } from 'zod';

export const playlistPositionSchema = z.enum(['top', 'bottom']);
export type PlaylistPosition = z.infer<typeof playlistPositionSchema>;
