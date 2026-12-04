import { z } from 'zod';

export const playlistPositionSchema = z.enum(['top', 'bottom', 'ask']);
export type PlaylistPosition = z.infer<typeof playlistPositionSchema>;
