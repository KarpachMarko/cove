import { NavidromeClient, PAGE_SIZE } from '@cove/core';
import type { QueueEntry } from '@cove/core';
import { QueryClient } from '@tanstack/react-query';
import { expect, it, vi } from 'vitest';
import { creditOptions, mediaArtist } from '../search/track-credits';
import { createCarCatalog, queueMediaId } from './car-catalog';

const song = {
  id: 'song',
  title: 'Track',
  artist: 'Artist',
  album: 'Album',
  duration: 10,
};

function setup() {
  const library = new NavidromeClient({
    url: 'https://music.example',
    username: 'test',
    token: 'token',
    salt: 'salt',
  });
  const cache = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  });
  return {
    library,
    cache,
    catalog: createCarCatalog(cache, library, 'connection'),
  };
}

it('selects Now Playing ids without browsing first, including repeated songs', async () => {
  const { catalog } = setup();
  const queue = ['one', 'two"\\'].map((key) => ({ key, song }));
  const ids = queue.map(({ key }) => queueMediaId(key));
  expect(ids.map((id) => catalog.selection(id))).toEqual(
    queue.map(({ key }) => ({ queueKey: key })),
  );
  const items = await catalog.children('queue', queue);
  expect(items.map(({ id }) => id)).toEqual(ids);
});

it('exposes queue entries outside the first page with distinct ids for repeated songs', async () => {
  const { catalog } = setup();
  const queue: QueueEntry[] = Array.from(
    { length: PAGE_SIZE + 2 },
    (_, index) => ({
      key: String(index),
      song,
    }),
  );
  const first = await catalog.children('queue', queue);
  const next = first.at(-1)!;
  expect(next.browsable).toBe(true);
  const remaining = await catalog.children(next.id, queue);
  expect(remaining.map(({ id }) => catalog.selection(id))).toEqual([
    { queueKey: String(PAGE_SIZE) },
    { queueKey: String(PAGE_SIZE + 1) },
  ]);
});

it('selects the exact occurrence from a playlist and rejects a stale selection after an edit', async () => {
  const { library, cache, catalog } = setup();
  const playlist = {
    id: 'playlist',
    name: 'Playlist',
    owner: '',
    songCount: 2,
    readonly: false,
    entry: [song, song],
  };
  vi.spyOn(library, 'playlists').mockResolvedValue([playlist]);
  vi.spyOn(library, 'playlist').mockResolvedValue(playlist);
  const [folder] = await catalog.children(
    JSON.stringify(['playlists', '', 0]),
    [],
  );
  const [first, second] = await catalog.children(folder!.id, []);
  expect(first!.id).not.toBe(second!.id);
  const selection = catalog.selection(second!.id);
  if (!selection?.seed) throw new Error('Expected a playlist selection.');
  expect(selection.index).toBe(1);
  const signal = new AbortController().signal;
  await expect(selection.seed(signal)).resolves.toEqual([song, song]);

  cache.setQueryData(['library', 'playlist', playlist.id], {
    ...playlist,
    entry: [song, { ...song, id: 'replacement' }],
  });
  await expect(selection.seed(signal)).resolves.toEqual([]);
});

it('refreshes native and car queue credits without changing the queue identity', async () => {
  const { cache, catalog } = setup();
  const track = {
    ...song,
    provider: 'deezer' as const,
    target: 'deezer:track:42',
  };
  const queued = {
    ...song,
    id: track.target,
    providerPlayback: { track, sessionId: 'session' },
  };
  const queue = [{ key: 'one', song: queued }];
  const [before] = await catalog.children('queue', queue);
  expect(before?.artist).toBe('Artist');
  cache.setQueryData(creditOptions(null, 'connection', track, true).queryKey, [
    'Artist',
    'Guest',
  ]);
  expect(mediaArtist(cache, 'connection', queued)).toBe('Artist, Guest');
  expect(mediaArtist(cache, 'other', queued)).toBe('Artist');
  expect(mediaArtist(cache, 'connection', song)).toBe('Artist');
  const [after] = await catalog.children('queue', queue);
  expect(after).toEqual({ ...before, artist: 'Artist, Guest' });
  expect(queued.artist).toBe('Artist');
});

it('includes inline provider credits before any lookup', () => {
  const { cache } = setup();
  const track = {
    ...song,
    provider: 'deezer' as const,
    target: 'deezer:track:42',
    contributors: ['Guest', 'Artist'],
  };
  expect(
    mediaArtist(cache, 'connection', {
      ...song,
      providerPlayback: { track, sessionId: 'session' },
    }),
  ).toBe('Artist, Guest');
});
