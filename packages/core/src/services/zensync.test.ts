import { describe, expect, it, vi } from 'vitest';
import { ZenSyncClient } from './zensync';
import type { Fetch } from './http';
const track = {
  id: 12,
  title: 'Tides',
  duration: 180,
  artist: { name: 'Cove' },
  album: { title: 'Blue' },
};
function client(payload: unknown) {
  const fetcher = vi
    .fn<Fetch>()
    .mockResolvedValue(new Response(JSON.stringify(payload)));
  return {
    fetcher,
    api: new ZenSyncClient(
      { url: 'https://zen.example.com/base', apiKey: 'test-key' },
      fetcher,
    ),
  };
}

describe('ZenSync source contract', () => {
  it('submits a deletion request for a Navidrome song using its own idempotency key', async () => {
    const { api, fetcher } = client({ id: 'request-1' });
    await expect(
      api.requestDeletion('song-1', 'delete-key-1'),
    ).resolves.toEqual({ id: 'request-1' });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe(
      'https://zen.example.com/base/api/v2/deletion-requests',
    );
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-key',
        'Idempotency-Key': 'delete-key-1',
      },
      body: JSON.stringify({ songId: 'song-1' }),
    });
  });
  it.each([
    { target: 'library-donor' },
    { providerTarget: 'lossless:track:one:12' },
  ])('queues audio replacement using %j', async (recording) => {
    const { api, fetcher } = client({ id: 'replacement-1' });
    await expect(
      api.replaceSong('original', recording, 'stable-key'),
    ).resolves.toEqual({
      id: 'replacement-1',
    });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://zen.example.com/base/api/v2/song-replacements');
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer test-key',
        'Idempotency-Key': 'stable-key',
      },
      body: JSON.stringify({
        source: 'original',
        ...recording,
        allowFormatChange: true,
      }),
    });
    fetcher.mockResolvedValueOnce(
      Response.json({ id: 'replacement-1', state: 'completed' }),
    );
    await expect(api.songReplacement('replacement-1')).resolves.toMatchObject({
      state: 'completed',
    });
    expect(fetcher.mock.calls[1]?.[0]).toBe(`${url}/replacement-1`);
  });
  it('loads the staged recording and approves its checksum with the selected metadata', async () => {
    const tags = {
      title: 'Tides',
      artist: 'Library credit',
      album: 'Blue',
      albumArtist: 'Cove',
      track: '1',
      disc: '',
      date: '',
      artwork: true,
    };
    const review = {
      checksum: 'staged-file-hash',
      selectedArtist: 'Provider credit',
      original: tags,
      downloaded: {
        ...tags,
        artist: 'Embedded credit',
        album: '',
        artwork: false,
      },
    };
    const { api, fetcher } = client({ id: 'job', state: 'failed', review });
    await expect(api.songReplacement('job')).resolves.toMatchObject({ review });
    const audio = api.replacementReviewAudio('job', review.checksum);
    expect(audio.uri).toBe(
      'https://zen.example.com/base/api/v2/song-replacements/job/audio?checksum=staged-file-hash',
    );
    expect(audio.headers.Authorization).toBe('Bearer test-key');
    fetcher.mockResolvedValueOnce(
      Response.json({ id: 'job', state: 'queued' }),
    );
    await expect(
      api.approveReplacementReview('job', review.checksum, 'downloaded'),
    ).resolves.toMatchObject({
      state: 'queued',
    });
    expect(fetcher.mock.calls[1]).toMatchObject([
      'https://zen.example.com/base/api/v2/song-replacements/job/review',
      {
        method: 'POST',
        body: JSON.stringify({
          checksum: review.checksum,
          metadata: 'downloaded',
        }),
      },
    ]);
  });
  it('uses bearer authentication with details and an explicit provider', async () => {
    const { api, fetcher } = client({
      tracks: [track],
      warnings: ['Example warning'],
    });
    const result = await api.search('tides', 'deezer');
    expect(result.tracks[0]?.target).toBe('deezer:track:12');
    expect(result.warnings).toEqual(['Example warning']);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain('/base/api/v2/search?');
    expect(new URL(String(url)).searchParams.get('provider')).toBe('deezer');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(String(url)).not.toContain('test-key');
  });
  it('never collapses two lossless sources with the same numeric id', async () => {
    const { api } = client([
      { ...track, provider: 'lossless', source: 'one' },
      { ...track, provider: 'lossless', source: 'two' },
    ]);
    expect(
      (await api.search('tides', 'lossless')).tracks.map((row) => row.target),
    ).toEqual(['lossless:track:one:12', 'lossless:track:two:12']);
  });
  it('deduplicates repeated provider recording identities while retaining source order', async () => {
    const first = { ...track, provider: 'lossless', source: 'main' };
    const { api } = client([
      first,
      { ...first, title: 'Duplicate catalog entry' },
      { ...first, source: 'other' },
    ]);
    const result = await api.search('tides', 'lossless');
    expect(result.tracks.map((item) => item.target)).toEqual([
      'lossless:track:main:12',
      'lossless:track:other:12',
    ]);
    expect(result.tracks[0]?.title).toBe('Tides');
  });
  it('rejects lossless identities missing their source', async () => {
    await expect(
      client([{ ...track, provider: 'lossless' }]).api.search(
        'tides',
        'lossless',
      ),
    ).rejects.toThrow('could not read');
  });
  it('rejects an implicit lossless recording without a source identity', async () => {
    await expect(
      client([track]).api.search('tides', 'lossless'),
    ).rejects.toThrow('source identity');
  });
  it('keeps recording version information', async () => {
    const result = await client([
      { ...track, title_version: '(Live)' },
    ]).api.search('tides', 'deezer');
    expect(result.tracks[0]?.title).toBe('Tides (Live)');
  });
  it('supports null provider result lists', async () => {
    expect(
      (await client({ tracks: null }).api.search('tides', 'deezer')).tracks,
    ).toEqual([]);
  });
  it('reads acquisition state from the scoped request list', async () => {
    const row = {
      id: 'request-1',
      target: 'deezer:track:1',
      state: 'awaiting_approval',
    };
    const { api, fetcher } = client([{ ...row, owner: 'user' }]);
    expect(await api.requests()).toEqual([row]);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe('https://zen.example.com/base/api/v2/requests');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
  });
  it('submits an exact provider target and preserves the caller idempotency key', async () => {
    const { api, fetcher } = client({ id: 'request-1' });
    expect(
      await api.requestTrack('lossless:track:one:12', 'stable-retry-key'),
    ).toEqual({ id: 'request-1' });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe('https://zen.example.com/base/api/v2/requests');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({
      'Idempotency-Key': 'stable-retry-key',
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      target: 'lossless:track:one:12',
    });
  });
});

describe('ZenSync discovery and playback', () => {
  it('searches and plays Hitmo without converting its track IDs to Deezer targets', async () => {
    const { api, fetcher } = client({
      tracks: [{ ...track, provider: 'hitmo', album: { title: '' } }],
    });
    const { tracks } = await api.search('Tides', 'hitmo');
    const recording = tracks[0]!;
    const search = new URL(String(fetcher.mock.calls[0]?.[0])).searchParams;
    expect(search.get('provider')).toBe('hitmo');
    expect(recording).toMatchObject({
      target: 'hitmo:track:12',
      provider: 'hitmo',
      album: '',
    });
    const stream = api.stream(recording, 'test-session');
    const url = new URL(stream.uri);
    expect(url.pathname).toBe('/base/api/v2/providers/hitmo/stream');
    expect(url.searchParams.get('target')).toBe('hitmo:track:12');
    expect(stream.headers.Authorization).toBe('Bearer test-key');
    expect(stream.uri).not.toContain('test-key');

    fetcher.mockResolvedValueOnce(Response.json({ id: 'hitmo-request' }));
    await api.requestTrack(recording.target, 'request-key');
    expect(JSON.parse(String(fetcher.mock.calls[1]?.[1]?.body))).toEqual({
      target: 'hitmo:track:12',
    });
  });
  it('keeps Deezer artist and album links for playback navigation', async () => {
    const { api } = client([
      {
        ...track,
        artist: { name: 'Cove', id: 17 },
        album: { title: 'Blue', id: 42 },
      },
    ]);
    const result = await api.search('Cove', 'deezer');
    expect(result.tracks[0]).toMatchObject({
      artistTarget: 'deezer:artist:17',
      albumTarget: 'deezer:album:42',
    });
  });
  it('decodes Deezer artists and releases and opts in to artist search', async () => {
    const { api, fetcher } = client({
      tracks: [],
      artists: [
        {
          id: 17,
          name: 'Cove',
          picture_big: 'https://art.example.com/cove.jpg',
        },
      ],
      albums: [
        { id: 42, title: 'Blue', artist: { name: 'Cove' }, releaseType: 'ep' },
      ],
    });
    const result = await api.search('Cove', 'deezer');
    expect(result.artists).toEqual([
      {
        target: 'deezer:artist:17',
        name: 'Cove',
        artwork: 'https://art.example.com/cove.jpg',
      },
    ]);
    expect(result.albums[0]?.target).toBe('deezer:album:42');
    expect(result.albums[0]?.releaseType).toBe('ep');
    expect(
      new URL(String(fetcher.mock.calls[0]?.[0])).searchParams.get('artists'),
    ).toBe('1');
  });

  it('keeps opaque album identities and sends stream credentials only in the header', async () => {
    const { api } = client({
      tracks: [
        { ...track, provider: 'lossless', source: 'qobuz', readable: false },
      ],
      albums: [
        {
          id: 0,
          source: 'qobuz',
          sourceId: 'opaque-id',
          title: 'Blue',
          artist: { name: 'Cove' },
        },
      ],
    });
    const result = await api.search('Cove', 'lossless');
    expect(result.albums[0]?.target).toBe('lossless:album:qobuz:opaque-id');
    const recording = result.tracks[0]!;
    expect(recording.readable).toBe(false);
    const stream = api.stream(recording, 'test-session');
    const url = new URL(stream.uri);
    expect(url.pathname).toBe('/base/api/v2/providers/lossless/stream');
    expect(url.searchParams.get('target')).toBe('lossless:track:qobuz:12');
    expect(url.searchParams.get('sid')).toBe('test-session');
    expect(stream.uri).not.toContain('test-key');
    expect(stream.headers.Authorization).toBe('Bearer test-key');
  });
});
