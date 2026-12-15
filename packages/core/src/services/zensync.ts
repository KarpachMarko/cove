import { z } from 'zod';
import { providerNameSchema } from '../models';
import type {
  ProviderAlbum,
  ProviderArtist,
  ProviderName,
  ProviderTrack,
  Session,
} from '../models';
import { jsonRequest, ServiceError } from './http';
import type { Fetch } from './http';

const position = z.number().int().positive().optional().catch(undefined);
const trackSchema = z
  .object({
    provider: providerNameSchema.optional(),
    source: z.string().optional(),
    readable: z.boolean().nullish(),
    contributors: z
      .array(z.object({ name: z.string() }))
      .nullish()
      .catch(undefined),
    discNumber: position,
    trackNumber: position,
    disk_number: position,
    track_position: position,
    isrc: z.string().nullish(),
    id: z.number(),
    title: z.string(),
    title_version: z.string().optional(),
    duration: z.number(),
    artist: z.object({ name: z.string(), id: z.number().nullish() }),
    album: z.object({
      title: z.string(),
      cover_medium: z.string().optional(),
      id: z.number().nullish(),
    }),
  })
  .refine(
    (track) => track.provider !== 'lossless' || Boolean(track.source),
    'Lossless tracks require a source identity.',
  );
const artistSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  picture_big: z.string().optional(),
});
const albumSchema = z.object({
  id: z.number().nullish(),
  provider: providerNameSchema.optional(),
  source: z.string().optional(),
  sourceId: z.string().optional(),
  title: z.string(),
  artist: z.object({ name: z.string(), id: z.number().nullish() }),
  artwork: z.string().optional(),
  releaseDate: z.string().nullish(),
  releaseType: z.string().optional(),
});
const detailedSearchSchema = z.object({
  tracks: z
    .array(trackSchema)
    .nullish()
    .transform((tracks) => tracks ?? []),
  albums: z
    .array(albumSchema)
    .nullish()
    .transform((albums) => albums ?? []),
  artists: z
    .array(artistSchema)
    .nullish()
    .transform((artists) => artists ?? []),
  album: albumSchema.nullish(),
  artist: artistSchema.nullish(),
  warnings: z.array(z.string()).optional().default([]),
});
const searchSchema = z.union([
  z
    .array(trackSchema)
    .nullable()
    .transform((tracks) => detailedSearchSchema.parse({ tracks })),
  detailedSearchSchema,
]);
type Catalog = {
  tracks: ProviderTrack[];
  albums: ProviderAlbum[];
  artists: ProviderArtist[];
  album?: ProviderAlbum;
  artist?: ProviderArtist;
  warnings: string[];
};
function providerAlbum(
  album: z.infer<typeof albumSchema>,
  provider: ProviderName,
): ProviderAlbum | undefined {
  const name = album.provider ?? provider;
  const id = album.sourceId ?? album.id;
  if (!id || name === 'hitmo' || (name === 'lossless' && !album.source)) return;
  return {
    target:
      name === 'lossless'
        ? `lossless:album:${album.source}:${id}`
        : `deezer:album:${id}`,
    provider: name,
    title: album.title,
    artist: album.artist.name,
    artistTarget:
      name === 'deezer' && album.artist.id
        ? `deezer:artist:${album.artist.id}`
        : undefined,
    artwork: album.artwork,
    releaseDate: album.releaseDate ?? undefined,
    releaseType: album.releaseType,
  };
}
function providerArtist(artist: z.infer<typeof artistSchema>): ProviderArtist {
  return {
    target: `deezer:artist:${artist.id}`,
    name: artist.name,
    artwork: artist.picture_big,
  };
}

const replacementMetadataSchema = z.object({
  title: z.string(),
  artist: z.string(),
  album: z.string(),
  albumArtist: z.string(),
  track: z.string(),
  disc: z.string(),
  date: z.string(),
  artwork: z.boolean(),
});
const replacementReviewSchema = z.object({
  checksum: z.string(),
  selectedArtist: z.string(),
  original: replacementMetadataSchema,
  downloaded: replacementMetadataSchema,
});
export const replacementMetadataChoiceSchema = z.enum([
  'original',
  'downloaded',
]);
export type ReplacementMetadataChoice = z.infer<
  typeof replacementMetadataChoiceSchema
>;
export type ReplacementReview = z.infer<typeof replacementReviewSchema>;

const songReplacementSchema = z.object({
  id: z.string(),
  state: z.enum(['queued', 'running', 'completed', 'failed']),
  review: replacementReviewSchema.optional(),
  replacementTitle: z.string().optional(),
});
export type ReplacementRecording =
  { target: string } | { providerTarget: string };

export class ZenSyncClient {
  constructor(
    private readonly connection: NonNullable<Session['zensync']>,
    private readonly fetcher: Fetch = fetch,
  ) {}
  private headers() {
    return {
      Authorization: `Bearer ${this.connection.apiKey}`,
      Accept: 'application/json',
    };
  }
  async search(
    query: string,
    provider: ProviderName,
    signal?: AbortSignal,
  ): Promise<Catalog> {
    const params = new URLSearchParams({ q: query, provider, details: '1' });
    if (provider === 'deezer') params.set('artists', '1');
    const result = await jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/search?${params}`,
      searchSchema,
      { signal, headers: this.headers() },
    );
    const seenTargets = new Set<string>();
    return {
      warnings: result.warnings,
      albums: result.albums.flatMap((album) => {
        const item = providerAlbum(album, provider);
        return item ? [item] : [];
      }),
      artists: result.artists.map(providerArtist),
      album: result.album ? providerAlbum(result.album, provider) : undefined,
      artist: result.artist ? providerArtist(result.artist) : undefined,
      tracks: result.tracks
        .map((track) => {
          const source = track.provider ?? provider;
          if (source === 'lossless' && !track.source)
            throw new ServiceError(
              'ZenSync returned a recording without its source identity.',
            );
          return {
            target:
              source === 'lossless'
                ? `lossless:track:${track.source}:${track.id}`
                : `${source}:track:${track.id}`,
            provider: source,
            title:
              track.title_version &&
              !track.title
                .toLowerCase()
                .includes(track.title_version.toLowerCase())
                ? `${track.title} ${track.title_version}`
                : track.title,
            artist: track.artist.name,
            contributors: track.contributors
              ?.map(({ name }) => name.trim())
              .filter(Boolean),
            album: track.album.title,
            duration: track.duration,
            readable: track.readable ?? undefined,
            discNumber: track.discNumber ?? track.disk_number,
            trackNumber: track.trackNumber ?? track.track_position,
            isrc: track.isrc?.trim() || undefined,
            artwork: track.album.cover_medium,
            albumTarget:
              source === 'deezer' && track.album.id
                ? `deezer:album:${track.album.id}`
                : undefined,
            artistTarget:
              source === 'deezer' && track.artist.id
                ? `deezer:artist:${track.artist.id}`
                : undefined,
          };
        })
        .filter((track) => {
          // Provider search can repeat one recording. Its source-qualified target
          // is the identity for display, acquisition, and request receipts.
          // An album may intentionally contain the same recording twice.
          if (query.startsWith(`${provider}:album:`)) return true;
          if (seenTargets.has(track.target)) return false;
          seenTargets.add(track.target);
          return true;
        }),
    };
  }
  stream(track: ProviderTrack, sessionId: string) {
    const params = new URLSearchParams({
      target: track.target,
      sid: sessionId,
    });
    return {
      uri: `${this.connection.url}/api/v2/providers/${track.provider}/stream?${params}`,
      headers: { Authorization: this.headers().Authorization },
    };
  }
  replaceSong(
    songId: string,
    recording: ReplacementRecording,
    idempotencyKey: string,
  ) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/song-replacements`,
      z.object({ id: z.string() }),
      {
        method: 'POST',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          source: songId,
          ...recording,
          allowFormatChange: true,
        }),
      },
    );
  }
  songReplacement(id: string, signal?: AbortSignal) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/song-replacements/${encodeURIComponent(id)}`,
      songReplacementSchema,
      { headers: this.headers(), signal },
    );
  }
  replacementReviewAudio(id: string, checksum: string) {
    return {
      uri: `${this.connection.url}/api/v2/song-replacements/${encodeURIComponent(id)}/audio?${new URLSearchParams({ checksum })}`,
      headers: { Authorization: this.headers().Authorization },
    };
  }
  approveReplacementReview(
    id: string,
    checksum: string,
    metadata: ReplacementMetadataChoice,
  ) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/song-replacements/${encodeURIComponent(id)}/review`,
      songReplacementSchema,
      {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ checksum, metadata }),
      },
    );
  }
  discardReplacementReview(id: string, checksum: string) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/song-replacements/${encodeURIComponent(id)}/review?${new URLSearchParams({ checksum })}`,
      songReplacementSchema,
      { method: 'DELETE', headers: this.headers() },
    );
  }
  requestDeletion(songId: string, idempotencyKey: string) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/deletion-requests`,
      z.object({ id: z.string() }),
      {
        method: 'POST',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ songId }),
      },
    );
  }
  requests(signal?: AbortSignal) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/requests`,
      z.array(
        z.object({ id: z.string(), target: z.string(), state: z.string() }),
      ),
      { headers: this.headers(), signal },
    );
  }
  requestTrack(target: string, idempotencyKey: string) {
    return jsonRequest(
      this.fetcher,
      `${this.connection.url}/api/v2/requests`,
      z.object({ id: z.string() }),
      {
        method: 'POST',
        headers: {
          ...this.headers(),
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ target }),
      },
    );
  }
}
