import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PAGE_SIZE,
  ServiceError,
  type Song,
  type ProviderTrack,
} from '@cove/core';
import { acquisitionOptions } from '../search/acquisition';
import { ensurePlaylistSong, resolveRecording } from './provider-playlist';

const track: ProviderTrack = {
  target: 'deezer:track:1',
  provider: 'deezer',
  title: 'Tides',
  album: 'Blue',
  artist: 'Cove',
  duration: 180,
  isrc: 'GBABC1234567',
};
const song: Song = {
  id: 'indexed',
  title: 'Tides',
  album: 'Blue',
  artist: 'Cove',
  duration: 180,
  isrc: ['gbabc1234567'],
};
const page = (...song: Song[]) => ({ song, artist: [], album: [] });
function setup() {
  const cache = new QueryClient();
  const search = vi.fn(async () => page());
  const requestTrack = vi.fn(async () => ({ id: 'job' }));
  const status = (state: string) => [
    { id: 'job', target: track.target, state },
  ];
  const requests = vi.fn(async () => status('completed'));
  const providers = { requestTrack, requests };
  const progress = vi.fn();
  const request = (key = 'second-key') =>
    cache
      .getMutationCache()
      .build(
        cache,
        acquisitionOptions(cache, providers, 'connection', track.target),
      )
      .execute(key);
  const resolve = () =>
    resolveRecording({
      cache,
      library: { search },
      track,
      providers,
      providerKey: 'connection',
      request,
      progress,
    });
  return {
    cache,
    resolve,
    progress,
    search,
    requests,
    request,
    requestTrack,
    status,
  };
}
afterEach(() => vi.useRealTimers());
describe('acquiring a playlist song', () => {
  it('checks later library pages, rejects conflicting ISRCs and skips acquisition for an existing recording', async () => {
    const { resolve, search, requestTrack } = setup();
    search
      .mockResolvedValueOnce(
        page(
          ...Array<Song>(PAGE_SIZE).fill({
            ...song,
            id: 'wrong',
            isrc: ['OTHER'],
          }),
        ),
      )
      .mockResolvedValueOnce(page({ ...song, album: 'Different edition' }));
    expect((await resolve()).id).toBe(song.id);
    expect(requestTrack).not.toHaveBeenCalled();
  });
  it('shares an idempotency key and receipt across ambiguous errors and simultaneous submissions', async () => {
    const { request, requestTrack } = setup();
    requestTrack.mockRejectedValueOnce(new Error('lost response'));
    await expect(request('first-key')).rejects.toThrow('lost response');
    expect(await Promise.all([request(), request()])).toEqual([
      { id: 'job' },
      { id: 'job' },
    ]);
    expect(requestTrack.mock.calls).toEqual([
      [track.target, 'first-key'],
      [track.target, 'first-key'],
    ]);
  });
  it('polls the correct acquisition, then waits for indexing without submitting another request', async () => {
    vi.useFakeTimers();
    const {
      resolve,
      search,
      requests,
      requestTrack,
      progress,
      status,
      request,
    } = setup();
    await request('row-key');
    requests.mockResolvedValueOnce([
      { id: 'other', state: 'failed', target: track.target },
      ...status('queued'),
    ]);
    search
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page())
      .mockResolvedValueOnce(page(song));
    const result = resolve();
    await vi.advanceTimersByTimeAsync(10000);
    expect(await result).toEqual(song);
    expect(requestTrack).toHaveBeenCalledTimes(1);
    expect(requests).toHaveBeenCalledTimes(2);
    expect(progress).toHaveBeenCalledWith(expect.stringContaining('acquire'));
    expect(progress).toHaveBeenCalledWith(expect.stringContaining('index'));
  });
  it('uses the library when the key only allows request creation', async () => {
    const { resolve, search, requests } = setup();
    search.mockResolvedValueOnce(page()).mockResolvedValueOnce(page(song));
    requests.mockRejectedValueOnce(new ServiceError('denied', 403));
    expect(await resolve()).toEqual(song);
  });
  it.each(['failed', 'declined', 'withdrawn', 'blocked'])(
    'reports a terminal acquisition failure (%s)',
    async (state) => {
      const { resolve, requests, status } = setup();
      requests.mockResolvedValueOnce(status(state));
      await expect(resolve()).rejects.toThrow('acquisition ' + state);
    },
  );
  it('bounds the indexing wait and resumes on retry without a duplicate request', async () => {
    vi.useFakeTimers();
    const { resolve, search, requestTrack } = setup();
    const result = expect(resolve()).rejects.toThrow('did not index');
    await vi.advanceTimersByTimeAsync(300000);
    await result;
    search.mockResolvedValueOnce(page()).mockResolvedValueOnce(page(song));
    expect(await resolve()).toEqual(song);
    expect(requestTrack).toHaveBeenCalledTimes(1);
  });
  it.each(['top', 'bottom'] as const)(
    'reconciles an ambiguous %s write against the playlist before retrying',
    async (position) => {
      const entry = [{ ...song, id: 'old' }];
      const library = {
        playlist: async () => ({
          id: 'p',
          name: 'Mix',
          owner: 'user',
          songCount: entry.length,
          readonly: false,
          entry,
        }),
        savePlaylistOrder: vi.fn(
          async (_id: string, ids: readonly string[]) => {
            expect(ids).toEqual(['indexed', 'old']);
            entry.unshift(song);
            throw new Error('lost response');
          },
        ),
        addPlaylistSong: vi.fn(async (_id: string, id: string) => {
          expect(id).toBe('indexed');
          entry.push(song);
          throw new Error('lost response');
        }),
      };
      const submit = () => ensurePlaylistSong(library, 'p', song.id, position);
      await expect(submit()).rejects.toThrow('lost response');
      await submit();
      expect(entry.map((item) => item.id)).toEqual(
        position === 'top' ? ['indexed', 'old'] : ['old', 'indexed'],
      );
    },
  );
});
