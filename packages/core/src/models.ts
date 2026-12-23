import { z } from 'zod';

export const songSchema = z.object({
  id: z.string(),
  title: z.string(),
  artist: z.string().default('Unknown artist'),
  album: z.string().default(''),
  albumId: z.string().optional(),
  artistId: z.string().optional(),
  coverArt: z.string().optional(),
  duration: z.number().nonnegative().default(0),
  track: z.number().optional(),
  discNumber: z.number().nullish(),
  path: z.string().nullish(),
  created: z.string().nullish().catch(undefined),
  suffix: z.string().nullish(),
  bitRate: z.number().positive().nullish().catch(undefined),
  samplingRate: z.number().positive().nullish().catch(undefined),
  isrc: z.array(z.string()).optional(),
});
export const albumSchema = z.object({
  id: z.string(),
  name: z.string(),
  artist: z.string().default('Unknown artist'),
  artistId: z.string().optional(),
  coverArt: z.string().optional(),
  songCount: z.number().default(0),
  year: z.number().nullish().catch(undefined),
  releaseDate: z
    .union([
      z.string(),
      z.object({
        year: z.number(),
        month: z.number().optional(),
        day: z.number().optional(),
      }),
    ])
    .nullish()
    .catch(undefined),
  releaseTypes: z.array(z.string()).nullish(),
});
export const artistSchema = z.object({
  id: z.string(),
  name: z.string(),
  coverArt: z.string().optional(),
  albumCount: z.number().default(0),
});
export const playlistSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string().default(''),
  coverArt: z.string().optional(),
  songCount: z.number().default(0),
  readonly: z.boolean().default(false),
});
export type Song = z.infer<typeof songSchema>;
export type Album = z.infer<typeof albumSchema>;
export type Artist = z.infer<typeof artistSchema>;
export type Playlist = z.infer<typeof playlistSchema>;
export type PlaylistDetail = Playlist & { entry: Song[] };
export type AlbumDetail = Album & { song: Song[] };
export type ArtistDetail = Artist & { album: Album[] };
export type LibrarySearch = { song: Song[]; album: Album[]; artist: Artist[] };
export const providerNameSchema = z.enum(['deezer', 'lossless', 'hitmo']);
export type ProviderName = z.infer<typeof providerNameSchema>;
export type ProviderTrack = {
  target: string;
  provider: ProviderName;
  title: string;
  artist: string;
  album: string;
  duration: number;
  artwork?: string;
  readable?: boolean;
  contributors?: string[];
  discNumber?: number;
  trackNumber?: number;
  isrc?: string;
  albumTarget?: string;
  artistTarget?: string;
};
export type ProviderAlbum = {
  target: string;
  provider: ProviderName;
  title: string;
  artist: string;
  artwork?: string;
  artistTarget?: string;
  releaseDate?: string;
  releaseType?: string;
};
export type ProviderArtist = {
  target: string;
  name: string;
  artwork?: string;
};
export const sessionSchema = z.object({
  accountId: z.string().uuid().optional(),
  navidrome: z.object({
    url: z.string().url(),
    username: z.string(),
    token: z.string(),
    salt: z.string(),
    playlistToken: z.string().min(1).optional(),
  }),
  zensync: z
    .object({
      url: z.string().url(),
      apiKey: z.string(),
      id: z.string().optional(),
    })
    .optional(),
});
export type Session = z.infer<typeof sessionSchema>;
export interface CredentialStorage {
  load(): Promise<Session | null>;
  save(session: Session): Promise<void>;
  clear(): Promise<void>;
}
