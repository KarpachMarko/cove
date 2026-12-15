import { QueryClient } from '@tanstack/react-query';
import { ZenSyncClient } from '@cove/core';
import { expect, it, vi } from 'vitest';
import { artistNames, creditOptions } from './track-credits';

const raw = {
  id: 42,
  title: 'Die With A Smile',
  artist: { name: 'Lady Gaga' },
  duration: 250,
  album: { title: 'Mayhem' },
};
const contributors = [
  { name: 'Lady Gaga', role: 'Main' },
  { name: ' Bruno Mars ' },
  { name: 'Bruno Mars' },
  { name: ' ' },
];
function client() {
  const fetcher = vi.fn<typeof fetch>(async () =>
    Response.json([
      { ...raw, id: 1, contributors: [{ name: 'Other' }] },
      { ...raw, contributors },
    ]),
  );
  return {
    fetcher,
    api: new ZenSyncClient(
      { url: 'https://example.com', apiKey: 'key' },
      fetcher,
    ),
  };
}
it('uses inline credits in provider order, retaining the primary artist for matching', async () => {
  const { api } = client();
  const track = (await api.search('Mayhem', 'deezer')).tracks[1]!;
  expect(track.artist).toBe('Lady Gaga');
  expect(artistNames(track)).toBe('Lady Gaga, Bruno Mars');
  expect(creditOptions(api, 'one', track, true).enabled).toBe(false);
});
it('loads missing credits only for visible Deezer tracks and shares the cached result by target and connection', async () => {
  const { api, fetcher } = client();
  fetcher.mockResolvedValueOnce(
    Response.json([{ ...raw, contributors: null }]),
  );
  const track = (await api.search('Smile', 'deezer')).tracks[0]!;
  expect(artistNames(track)).toBe('Lady Gaga');
  expect(creditOptions(api, 'one', track, false).enabled).toBe(false);
  expect(
    creditOptions(api, 'one', { ...track, provider: 'hitmo' }, true).enabled,
  ).toBe(false);
  const cache = new QueryClient();
  const options = creditOptions(api, 'one', track, true);
  expect(options.enabled).toBe(true);
  const names = await cache.fetchQuery(options);
  expect(artistNames(track, names)).toBe('Lady Gaga, Bruno Mars');
  expect(
    new URL(String(fetcher.mock.calls[1]?.[0])).searchParams.get('q'),
  ).toBe(track.target);
  await cache.fetchQuery(creditOptions(api, 'one', track, true));
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(
    cache.getQueryData(creditOptions(api, 'two', track, true).queryKey),
  ).toBeUndefined();
});
