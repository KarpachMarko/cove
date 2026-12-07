import { md5 } from 'js-md5';
import { z } from 'zod';
import {
  albumSchema,
  artistSchema,
  playlistSchema,
  songSchema,
} from '../models';
import type { Session, Song } from '../models';
import { jsonRequest, serverUrl, ServiceError } from './http';
import type { Fetch } from './http';

const songs = z
  .array(songSchema)
  .nullish()
  .transform((value) => value ?? []);
const albums = z
  .array(albumSchema)
  .nullish()
  .transform((value) => value ?? []);
const artists = z
  .array(artistSchema)
  .nullish()
  .transform((value) => value ?? []);
const searchSchema = z.object({ song: songs, album: albums, artist: artists });
const envelopeSchema = z.object({
  'subsonic-response': z
    .object({
      status: z.enum(['ok', 'failed']),
      error: z.object({ code: z.number(), message: z.string() }).optional(),
    })
    .passthrough(),
});
const lyricsSchema = z.object({
  lyricsList: z
    .object({
      structuredLyrics: z
        .array(
          z.object({
            synced: z.boolean(),
            offset: z.number().optional(),
            line: z.array(
              z.object({ value: z.string(), start: z.number().optional() }),
            ),
          }),
        )
        .nullish(),
    })
    .nullish(),
});
export type LyricsLine = { text: string; seconds?: number };

export const PAGE_SIZE = 60;
export const streamQualitySchema = z.enum([
  'server',
  'original',
  'high',
  'data-saver',
]);
export type StreamQuality = z.infer<typeof streamQualitySchema>;
const streamOptions: Record<StreamQuality, Record<string, string>> = {
  server: {},
  original: { format: 'raw' },
  high: { format: 'mp3', maxBitRate: '320' },
  'data-saver': { format: 'mp3', maxBitRate: '128' },
};
const PLAYBACK_PAGE_SIZE = 500;
export type PlaybackState = 'starting' | 'playing' | 'paused' | 'stopped';
const ok = z.object({ status: z.literal('ok') });

export function createNavidromeAuth(
  url: string,
  username: string,
  password: string,
  salt: string,
): Session['navidrome'] {
  // MD5 is required by Subsonic's token protocol; this is not password storage.
  return {
    url: serverUrl(url),
    username: username.trim(),
    token: md5(password + salt),
    salt,
  };
}

export class NavidromeClient {
  constructor(
    readonly connection: Session['navidrome'],
    private readonly fetcher: Fetch = fetch,
  ) {}
  private params(extra: Record<string, string> = {}) {
    return new URLSearchParams({
      u: this.connection.username,
      t: this.connection.token,
      s: this.connection.salt,
      v: '1.16.1',
      c: 'cove',
      f: 'json',
      ...extra,
    });
  }
  private async request<T>(
    endpoint: string,
    schema: z.ZodType<T>,
    params = new URLSearchParams(),
    signal?: AbortSignal,
    method = 'GET',
  ): Promise<T> {
    const all = this.params();
    params.forEach((value, key) => all.append(key, value));
    const url = `${this.connection.url}/rest/${endpoint}.view`;
    const response = await jsonRequest(
      this.fetcher,
      method === 'GET' ? `${url}?${all}` : url,
      envelopeSchema,
      {
        method,
        signal,
        headers: {
          Accept: 'application/json',
          ...(method === 'POST'
            ? { 'Content-Type': 'application/x-www-form-urlencoded' }
            : {}),
        },
        ...(method === 'POST' ? { body: all.toString() } : {}),
      },
    );
    const payload = response['subsonic-response'];
    if (payload.status !== 'ok')
      throw new ServiceError(
        payload.error?.code === 40 || payload.error?.code === 50
          ? 'Navidrome rejected the credentials or permissions. Check Connections.'
          : 'Navidrome could not complete this request. Please retry.',
        payload.error?.code === 40 || payload.error?.code === 50
          ? 401
          : payload.error?.code === 70
            ? 404
            : undefined,
      );
    const result = schema.safeParse(payload);
    if (!result.success)
      throw new ServiceError('Navidrome returned an unsupported response.');
    return result.data;
  }
  ping(signal?: AbortSignal) {
    return this.request(
      'ping',
      z.object({ status: z.literal('ok') }),
      undefined,
      signal,
    );
  }
  private async songPage(offset: number, count: number, signal?: AbortSignal) {
    const result = await this.request(
      'search3',
      z.object({ searchResult3: searchSchema }),
      new URLSearchParams({
        query: '',
        songCount: String(count),
        songOffset: String(offset),
        albumCount: '0',
        artistCount: '0',
      }),
      signal,
    );
    return result.searchResult3.song;
  }
  async randomSongs(size: number, signal?: AbortSignal): Promise<Song[]> {
    const result = await this.request(
      'getRandomSongs',
      z.object({ randomSongs: z.object({ song: songs }) }),
      new URLSearchParams({ size: String(size) }),
      signal,
    );
    return result.randomSongs.song;
  }
  songs(offset = 0, signal?: AbortSignal) {
    return this.songPage(offset, PAGE_SIZE, signal);
  }
  playbackSongs(offset: number, signal?: AbortSignal) {
    return this.songPage(offset, PLAYBACK_PAGE_SIZE, signal);
  }
  async song(id: string, signal?: AbortSignal) {
    const { song } = await this.request(
      'getSong',
      z.object({ song: songSchema }),
      new URLSearchParams({ id }),
      signal,
    );
    return song;
  }
  async isScanning(signal?: AbortSignal) {
    const { scanStatus } = await this.request(
      'getScanStatus',
      z.object({ scanStatus: z.object({ scanning: z.boolean() }) }),
      undefined,
      signal,
    );
    return scanStatus.scanning;
  }
  async allSongs(signal?: AbortSignal): Promise<Song[]> {
    const all: Song[] = [];
    for (;;) {
      const page = await this.playbackSongs(all.length, signal);
      if (!page.length) return all;
      all.push(...page);
    }
  }
  async albums(
    offset = 0,
    signal?: AbortSignal,
    order: 'newest' | 'alphabeticalByName' | 'alphabeticalByArtist' = 'newest',
  ) {
    const result = await this.request(
      'getAlbumList2',
      z.object({ albumList2: z.object({ album: albums }) }),
      new URLSearchParams({
        type: order,
        size: String(PAGE_SIZE),
        offset: String(offset),
      }),
      signal,
    );
    return result.albumList2.album;
  }
  async album(id: string, signal?: AbortSignal) {
    const { album } = await this.request(
      'getAlbum',
      z.object({ album: albumSchema.extend({ song: songs }) }),
      new URLSearchParams({ id }),
      signal,
    );
    return {
      ...album,
      song: album.song.map((song) => ({
        ...song,
        albumId: song.albumId || album.id,
        album: song.album || album.name,
        artistId:
          song.artistId ||
          (song.artist === album.artist ? album.artistId : undefined),
      })),
    };
  }
  async artists(signal?: AbortSignal) {
    const result = await this.request(
      'getArtists',
      z.object({
        artists: z.object({
          index: z.array(z.object({ artist: artists })).nullish(),
        }),
      }),
      undefined,
      signal,
    );
    return result.artists.index?.flatMap((index) => index.artist) ?? [];
  }
  async artist(id: string, signal?: AbortSignal) {
    return (
      await this.request(
        'getArtist',
        z.object({ artist: artistSchema.extend({ album: albums }) }),
        new URLSearchParams({ id }),
        signal,
      )
    ).artist;
  }
  async playlists(signal?: AbortSignal) {
    const result = await this.request(
      'getPlaylists',
      z.object({
        playlists: z.object({ playlist: z.array(playlistSchema).nullish() }),
      }),
      undefined,
      signal,
    );
    return result.playlists.playlist ?? [];
  }
  async playlist(id: string, signal?: AbortSignal) {
    return (
      await this.request(
        'getPlaylist',
        z.object({ playlist: playlistSchema.extend({ entry: songs }) }),
        new URLSearchParams({ id }),
        signal,
      )
    ).playlist;
  }
  async savePlaylistOrder(id: string, songIds: readonly string[]) {
    // createPlaylist with playlistId REPLACES its entries, retaining metadata and duplicate occurrences.
    const params = new URLSearchParams({ playlistId: id });
    songIds.forEach((songId) => params.append('songId', songId));
    await this.request(
      'createPlaylist',
      z.object({ status: z.literal('ok') }),
      params,
      undefined,
      'POST',
    );
  }
  async addPlaylistSong(
    id: string,
    songId: string,
    position: 'top' | 'bottom',
  ) {
    return this.addPlaylistSongs(id, [songId], position);
  }
  async addPlaylistSongs(
    id: string,
    songIds: readonly string[],
    position: 'top' | 'bottom',
  ) {
    if (!songIds.length) return;
    if (position === 'top') {
      const { entry } = await this.playlist(id);
      await this.savePlaylistOrder(id, [
        ...songIds,
        ...entry.map((song) => song.id),
      ]);
      return;
    }

    const params = new URLSearchParams({ playlistId: id });
    songIds.forEach((songId) => params.append('songIdToAdd', songId));
    await this.request('updatePlaylist', ok, params, undefined, 'POST');
  }
  async search(query: string, offset = 0, signal?: AbortSignal) {
    return (
      await this.request(
        'search3',
        z.object({ searchResult3: searchSchema }),
        new URLSearchParams({
          query,
          songCount: String(PAGE_SIZE),
          songOffset: String(offset),
          albumCount: offset === 0 ? '20' : '0',
          artistCount: offset === 0 ? '20' : '0',
        }),
        signal,
      )
    ).searchResult3;
  }
  async lyrics(
    song: Pick<Song, 'id' | 'artist' | 'title'>,
    signal?: AbortSignal,
  ): Promise<LyricsLine[]> {
    try {
      const result = await this.request(
        'getLyricsBySongId',
        lyricsSchema,
        new URLSearchParams({ id: song.id }),
        signal,
      );
      const entries =
        result.lyricsList?.structuredLyrics?.filter((entry) =>
          entry.line.some((line) => line.value.trim()),
        ) ?? [];
      const timed = entries.find(
        (entry) =>
          entry.synced && entry.line.every((line) => line.start !== undefined),
      );
      if (timed)
        return timed.line
          .map((line) => ({
            text: line.value,
            seconds: Math.max(0, (line.start! - (timed.offset ?? 0)) / 1000),
          }))
          .sort((a, b) => a.seconds - b.seconds);
      if (entries[0])
        return entries[0].line.map((line) => ({ text: line.value }));
    } catch (error) {
      // Older servers can reject the OpenSubsonic lyrics endpoint.
      if (
        signal?.aborted ||
        !(error instanceof ServiceError) ||
        (error.status !== undefined && error.status !== 404)
      )
        throw error;
    }
    const result = await this.request(
      'getLyrics',
      z.object({
        lyrics: z.object({ value: z.string().nullish() }).nullish(),
      }),
      new URLSearchParams({ artist: song.artist, title: song.title }),
      signal,
    );
    const text = result.lyrics?.value?.trim();
    return text ? text.split(/\r?\n/).map((line) => ({ text: line })) : [];
  }
  async supportsPlaybackReport(): Promise<boolean> {
    const result = await this.request(
      'getOpenSubsonicExtensions',
      z.object({
        openSubsonicExtensions: z.array(
          z.object({ name: z.string(), versions: z.array(z.number()) }),
        ),
      }),
    );
    return result.openSubsonicExtensions.some(
      (extension) =>
        extension.name === 'playbackReport' && extension.versions.includes(1),
    );
  }
  async reportPlayback(id: string, state: PlaybackState, seconds: number) {
    await this.request(
      'reportPlayback',
      ok,
      new URLSearchParams({
        mediaId: id,
        mediaType: 'song',
        state,
        positionMs: String(Math.round(Math.max(0, seconds) * 1000)),
        ignoreScrobble: 'true',
      }),
    );
  }
  async reportNowPlaying(id: string) {
    await this.request(
      'scrobble',
      ok,
      new URLSearchParams({ id, submission: 'false' }),
    );
  }
  artwork(id?: string, size = 500) {
    return id
      ? `${this.connection.url}/rest/getCoverArt.view?${this.params({ id, size: String(size) })}`
      : undefined;
  }
  stream(id: string, quality: StreamQuality = 'server') {
    return `${this.connection.url}/rest/stream.view?${this.params({ id, ...streamOptions[quality] })}`;
  }
}
