import { describe, expect, it, vi } from 'vitest';
import { loginNavidrome, NavidromeClient, PAGE_SIZE } from './navidrome';
import type { Fetch } from './http';
const connection = {
  url: 'https://music.example.com/subpath',
  username: 'listener',
  token: 'subsonic-token',
  salt: 'random-salt',
  playlistToken: 'web-token',
};
function response(payload: Record<string, unknown>) {
  return new Response(
    JSON.stringify({ 'subsonic-response': { status: 'ok', ...payload } }),
  );
}
function client(payload: Record<string, unknown>) {
  const fetcher = vi.fn<Fetch>().mockResolvedValue(response(payload));
  return { fetcher, api: new NavidromeClient(connection, fetcher) };
}
function calledUrl(fetcher: ReturnType<typeof vi.fn<Fetch>>) {
  return new URL(String(fetcher.mock.calls[0]?.[0]));
}

describe('Navidrome OpenSubsonic client', () => {
  it('prefers synchronized lyrics and applies the OpenSubsonic offset in milliseconds', async () => {
    const { api, fetcher } = client({
      lyricsList: {
        structuredLyrics: [
          { synced: false, line: [{ value: 'Plain text' }] },
          {
            synced: true,
            offset: 200,
            line: [
              { start: 2000, value: 'Second' },
              { start: 0, value: 'First' },
            ],
          },
        ],
      },
    });
    await expect(
      api.lyrics({ id: 'track', artist: 'Artist', title: 'Title' }),
    ).resolves.toEqual([
      { text: 'First', seconds: 0 },
      { text: 'Second', seconds: 1.8 },
    ]);
    expect(calledUrl(fetcher).pathname).toContain('/getLyricsBySongId.view');
    expect(calledUrl(fetcher).searchParams.get('id')).toBe('track');
  });
  it('falls back to static lyrics if the song-ID endpoint is unavailable', async () => {
    const { api, fetcher } = client({ lyrics: { value: 'First\r\nSecond' } });
    fetcher.mockResolvedValueOnce(new Response(null, { status: 404 }));
    await expect(
      api.lyrics({ id: 'track', artist: 'Artist', title: 'Title' }),
    ).resolves.toEqual([{ text: 'First' }, { text: 'Second' }]);
    const url = new URL(String(fetcher.mock.calls[1]?.[0]));
    expect(url.pathname).toContain('/getLyrics.view');
    expect(url.searchParams.get('artist')).toBe('Artist');
  });
  it('gets both tokens from one sign-in and checks Subsonic without sending the web token', async () => {
    const { fetcher } = client({});
    fetcher.mockResolvedValueOnce(
      Response.json({
        username: connection.username,
        token: connection.playlistToken,
        subsonicToken: connection.token,
        subsonicSalt: connection.salt,
      }),
    );
    const saved = await loginNavidrome(
      connection.url + '/',
      ' listener ',
      'test-password',
      fetcher,
    );
    expect(saved).toEqual(connection);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]).toMatchObject([
      connection.url + '/auth/login',
      {
        method: 'POST',
        redirect: 'error',
        body: JSON.stringify({
          username: 'listener',
          password: 'test-password',
        }),
      },
    ]);
    const ping = new URL(String(fetcher.mock.calls[1]?.[0]));
    expect(ping.searchParams.get('t')).toBe(connection.token);
    expect(ping.searchParams.get('s')).toBe(connection.salt);
    expect(JSON.stringify(fetcher.mock.calls[1])).not.toContain(
      connection.playlistToken,
    );
  });
  it('rejects login before saving an incomplete session', async () => {
    const fetcher = vi.fn<Fetch>().mockResolvedValue(
      Response.json({
        username: 'listener',
        subsonicToken: 'token',
        subsonicSalt: 'salt',
      }),
    );
    await expect(
      loginNavidrome(connection.url, 'listener', 'test-password', fetcher),
    ).rejects.toThrow('compatibility');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it('pings the configured subpath with token authentication', async () => {
    const { api, fetcher } = client({});
    await api.ping();
    const url = calledUrl(fetcher);
    expect(url.pathname).toBe('/subpath/rest/ping.view');
    expect(url.searchParams.get('t')).toBe(connection.token);
    expect(url.searchParams.has('p')).toBe(false);
  });
  it('sends pagination offsets for songs, including an empty browse query', async () => {
    const { api, fetcher } = client({ searchResult3: {} });
    expect(await api.songs(PAGE_SIZE)).toEqual([]);
    expect(calledUrl(fetcher).searchParams.get('songOffset')).toBe(
      String(PAGE_SIZE),
    );
    expect(calledUrl(fetcher).searchParams.get('query')).toBe('');
  });
  it('requests album sorting on the server for every paginated page', async () => {
    const { api, fetcher } = client({ albumList2: {} });
    await api.albums(PAGE_SIZE, undefined, 'alphabeticalByArtist');
    const params = calledUrl(fetcher).searchParams;
    expect(params.get('type')).toBe('alphabeticalByArtist');
    expect(params.get('offset')).toBe(String(PAGE_SIZE));
  });
  it('fetches complete song listings across multiple pages', async () => {
    const first = Array.from({ length: PAGE_SIZE }, (_, index) => ({
      id: `song-${index}`,
      title: `Song ${index}`,
    }));
    const fetcher = vi
      .fn<Fetch>()
      .mockResolvedValueOnce(response({ searchResult3: { song: first } }))
      .mockResolvedValueOnce(
        response({
          searchResult3: { song: [{ id: 'last', title: 'Last song' }] },
        }),
      )
      .mockResolvedValueOnce(response({ searchResult3: {} }));
    const api = new NavidromeClient(connection, fetcher);
    const songs = await api.allSongs();
    expect(
      Number(calledUrl(fetcher).searchParams.get('songCount')),
    ).toBeGreaterThan(PAGE_SIZE);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(songs).toHaveLength(PAGE_SIZE + 1);
    expect(songs.at(-1)?.id).toBe('last');
    expect(
      new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get(
        'songOffset',
      ),
    ).toBe(String(PAGE_SIZE));
  });
  it('loads a bounded random batch for cold shuffle', async () => {
    const { api, fetcher } = client({
      randomSongs: { song: [{ id: 'random-1', title: 'Tides' }] },
    });
    expect((await api.randomSongs(20)).map((song) => song.id)).toEqual([
      'random-1',
    ]);
    expect(calledUrl(fetcher).pathname).toBe(
      '/subpath/rest/getRandomSongs.view',
    );
    expect(calledUrl(fetcher).searchParams.get('size')).toBe('20');
  });
  it('keeps the default stream URL and requests the selected format or cap', () => {
    const api = new NavidromeClient(connection);
    const defaults = new URL(api.stream('id')).searchParams;
    expect(defaults.has('format')).toBe(false);
    expect(defaults.has('maxBitRate')).toBe(false);
    expect(
      new URL(api.stream('id', 'original')).searchParams.get('format'),
    ).toBe('raw');
    const capped = new URL(api.stream('id', 'data-saver')).searchParams;
    expect(capped.get('format')).toBe('mp3');
    expect(capped.get('maxBitRate')).toBe('128');
  });
  it('handles empty albums and playlists represented by omitted lists', async () => {
    expect(await client({ albumList2: {} }).api.albums()).toEqual([]);
    expect(await client({ playlists: {} }).api.playlists()).toEqual([]);
  });
  it('flattens the server artist index without changing order', async () => {
    const { api } = client({
      artists: {
        index: [
          { artist: [{ id: '1', name: 'Alpha' }] },
          { artist: [{ id: '2', name: 'Beta' }] },
        ],
      },
    });
    expect((await api.artists()).map((artist) => artist.name)).toEqual([
      'Alpha',
      'Beta',
    ]);
  });
  it('retains duplicate playlist occurrences on detail reads', async () => {
    const song = { id: 'song', title: 'Tides' };
    const { api } = client({
      playlist: { id: 'mix', name: 'Mix', entry: [song, song] },
    });
    expect((await api.playlist('mix')).entry).toHaveLength(2);
  });
  it('preserves release types in an artist discography', async () => {
    const { api } = client({
      artist: {
        id: 'artist',
        name: 'Cove',
        album: [{ id: 'single', name: 'Tides', releaseTypes: ['Single'] }],
      },
    });
    expect((await api.artist('artist')).album[0]?.releaseTypes).toEqual([
      'Single',
    ]);
  });
  it('fills missing album links without linking guest tracks to the album artist', async () => {
    const { api } = client({
      album: {
        id: 'release',
        name: 'Blue',
        artist: 'Cove',
        artistId: 'cove',
        song: [
          { id: 'first', title: 'Tides', artist: 'Cove' },
          { id: 'guest', title: 'Currents', artist: 'Guest' },
        ],
      },
    });
    const { song } = await api.album('release');
    expect(song[0]).toMatchObject({
      albumId: 'release',
      album: 'Blue',
      artistId: 'cove',
    });
    expect(song[1]?.albumId).toBe('release');
    expect(song[1]?.artistId).toBeUndefined();
  });
  function playlistClient(ids: string[], full?: string[], token = 'web-token') {
    const { fetcher } = client({});
    const playlist = {
      id: 'mix',
      name: 'Mix',
      songCount: ids.length,
      entry: ids.map((id) => ({ id, title: id })),
    };
    fetcher.mockResolvedValueOnce(response({ playlist })).mockResolvedValueOnce(
      response({
        playlists: {
          playlist: [{ ...playlist, songCount: full?.length ?? ids.length }],
        },
      }),
    );
    if (full)
      fetcher.mockResolvedValueOnce(
        Response.json(
          full.map((mediaFileId) => ({
            mediaFileId,
            missing: mediaFileId === 'gone',
          })),
        ),
      );
    const api = new NavidromeClient(
      { ...connection, playlistToken: token },
      fetcher,
    );
    return { api, fetcher };
  }
  function writtenIds(fetcher: ReturnType<typeof vi.fn<Fetch>>) {
    const [url, init] = fetcher.mock.calls.at(-1)!;
    expect(String(url)).toBe(
      'https://music.example.com/subpath/rest/createPlaylist.view',
    );
    expect(init?.method).toBe('POST');
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('playlistId')).toBe('mix');
    return body.getAll('songId');
  }
  it('saves duplicate occurrences in draft order without web access for complete playlists', async () => {
    const ids = ['a', 'b', 'b'];
    const { api, fetcher } = playlistClient(ids);
    await api.savePlaylistOrder('mix', ids, [1, 0, 2]);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(writtenIds(fetcher)).toEqual(['b', 'a', 'b']);
  });
  it.each([
    { order: [2, 0, 1], expected: ['gone', 'b', 'gone', 'a', 'a', 'gone'] },
    { order: [1, 2], expected: ['gone', 'gone', 'a', 'b', 'gone'] },
    { order: [], expected: ['gone', 'gone', 'gone'] },
  ])(
    'preserves every hidden occurrence when saving $order',
    async ({ order, expected }) => {
      const ids = ['a', 'a', 'b'];
      const { api, fetcher } = playlistClient(ids, [
        'gone',
        'a',
        'gone',
        'a',
        'b',
        'gone',
      ]);
      await api.savePlaylistOrder('mix', ids, order);
      const [url, init] = fetcher.mock.calls[2]!;
      expect(new URL(String(url)).pathname).toBe(
        '/subpath/api/playlist/mix/tracks',
      );
      expect(init?.headers).toMatchObject({
        'X-ND-Authorization': 'Bearer web-token',
      });
      expect(writtenIds(fetcher)).toEqual(expected);
    },
  );
  it('never replaces an incomplete playlist without authorization', async () => {
    const { api, fetcher } = playlistClient(['a'], ['gone', 'a'], '');
    await expect(api.savePlaylistOrder('mix', ['a'], [])).rejects.toThrow(
      'Sign in',
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it('rejects inconsistent native tracks and stale drafts before writing', async () => {
    const mismatch = playlistClient(['a'], ['gone', 'b']);
    await expect(
      mismatch.api.addPlaylistSong('mix', 'new', 'top'),
    ).rejects.toThrow('verify');
    expect(mismatch.fetcher).toHaveBeenCalledTimes(3);
    const stale = playlistClient(['b']);
    await expect(stale.api.savePlaylistOrder('mix', ['a'], [])).rejects.toThrow(
      'changed',
    );
    expect(stale.fetcher).toHaveBeenCalledTimes(2);
  });
  it('preserves song, album and artist search results', async () => {
    const { api, fetcher } = client({
      searchResult3: {
        song: [{ id: 's', title: 'Tides' }],
        album: [{ id: 'a', name: 'Blue' }],
        artist: [{ id: 'r', name: 'Cove' }],
      },
    });
    const result = await api.search('tides & blue');
    expect(result.song[0]?.title).toBe('Tides');
    expect(result.album).toHaveLength(1);
    expect(result.artist).toHaveLength(1);
    expect(calledUrl(fetcher).searchParams.get('query')).toBe('tides & blue');
  });
  it('prepends a song while preserving the original order and duplicates', async () => {
    const { api, fetcher } = playlistClient(
      ['a', 'b', 'a'],
      ['gone', 'a', 'b', 'a'],
    );
    await api.addPlaylistSong('mix', 'new', 'top');
    expect(writtenIds(fetcher)).toEqual(['new', 'gone', 'a', 'b', 'a']);
  });
  it('appends a song without replacing the existing entries', async () => {
    const { api, fetcher } = client({});
    await api.addPlaylistSong('mix', 'new', 'bottom');
    expect(fetcher.mock.calls).toHaveLength(1);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain('/updatePlaylist.view');
    expect(init?.method).toBe('POST');
    const body = new URLSearchParams(String(init?.body));
    expect(body.get('playlistId')).toBe('mix');
    expect(body.get('songIdToAdd')).toBe('new');
  });
  it('adds album tracks to a playlist in one request in their original order', async () => {
    const { api, fetcher } = client({});
    await api.addPlaylistSongs('mix', ['first', 'second', 'first'], 'bottom');
    expect(fetcher.mock.calls).toHaveLength(1);
    const [, init] = fetcher.mock.calls[0]!;
    expect(
      new URLSearchParams(String(init?.body)).getAll('songIdToAdd'),
    ).toEqual(['first', 'second', 'first']);
  });
  it('accepts OpenSubsonic song metadata with empty and multiple ISRCs', async () => {
    const songs = [
      { id: 'empty-isrc', title: 'Tides', isrc: [] },
      {
        id: 'multiple-isrc',
        title: 'Still',
        isrc: ['TEST00000001', 'TEST00000002'],
      },
    ];
    expect(
      await client({ searchResult3: { song: songs } }).api.songs(),
    ).toMatchObject(songs);
    expect(
      (await client({ searchResult3: { song: songs } }).api.search('fixture'))
        .song,
    ).toMatchObject(songs);
    expect(
      (
        await client({
          album: { id: 'album', name: 'Blue', song: songs },
        }).api.album('album')
      ).song,
    ).toMatchObject(songs);
    expect(
      (
        await client({
          playlist: { id: 'mix', name: 'Mix', entry: songs },
        }).api.playlist('mix')
      ).entry,
    ).toMatchObject(songs);
  });
  it('still rejects malformed ISRC metadata rather than dropping a whole field silently', async () => {
    await expect(
      client({
        searchResult3: { song: [{ id: 's', title: 'Tides', isrc: [123] }] },
      }).api.songs(),
    ).rejects.toThrow('unsupported response');
  });
  it('detects API-level authentication failures even on HTTP 200', async () => {
    const { api } = client({
      status: 'failed',
      error: { code: 40, message: 'Invalid credentials' },
    });
    await expect(api.ping()).rejects.toMatchObject({ status: 401 });
  });
  it('rejects malformed service data', async () => {
    await expect(client({ album: { id: 123 } }).api.album('a')).rejects.toThrow(
      'unsupported response',
    );
  });
  it('discovers playback reporting and sends position without incrementing play counts', async () => {
    const fetcher = vi
      .fn<Fetch>()
      .mockResolvedValueOnce(
        response({
          openSubsonicExtensions: [{ name: 'playbackReport', versions: [1] }],
        }),
      )
      .mockResolvedValueOnce(response({}));
    const api = new NavidromeClient(connection, fetcher);
    expect(await api.supportsPlaybackReport()).toBe(true);
    await api.reportPlayback('song/1', 'paused', 12.345);
    const url = new URL(String(fetcher.mock.calls[1]?.[0]));
    expect(url.pathname).toBe('/subpath/rest/reportPlayback.view');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      mediaId: 'song/1',
      mediaType: 'song',
      positionMs: '12345',
      state: 'paused',
      ignoreScrobble: 'true',
    });
  });
  it('uses a non-submission scrobble for legacy Now Playing', async () => {
    const { api, fetcher } = client({});
    await api.reportNowPlaying('song/1');
    const url = calledUrl(fetcher);
    expect(url.pathname).toBe('/subpath/rest/scrobble.view');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      id: 'song/1',
      submission: 'false',
    });
  });
  it('builds encoded artwork and stream URLs for the current session', () => {
    const { api } = client({});
    expect(api.artwork(undefined)).toBeUndefined();
    expect(new URL(api.stream('a/b & c')).searchParams.get('id')).toBe(
      'a/b & c',
    );
    expect(new URL(api.artwork('cover', 160)!).searchParams.get('size')).toBe(
      '160',
    );
  });
});
