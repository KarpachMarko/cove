import { ZenSyncClient } from '@cove/core';
import { describe, expect, it } from 'vitest';
import { artistReleaseSections } from '../library/artist-releases';

describe('Deezer artist discography', () => {
  it('uses the release types from ZenSync and keeps untyped releases visible', async () => {
    const artist = { id: 17, name: 'Cove' };
    const client = new ZenSyncClient(
      { url: 'https://zen.example.com', apiKey: 'fixture-key' },
      async () =>
        Response.json({
          artist,
          albums: [
            { id: 1, title: 'Blue', artist, releaseType: 'album' },
            { id: 2, title: 'Tides', artist, releaseType: 'single' },
            { id: 3, title: 'Coast', artist, releaseType: 'ep' },
            { id: 4, title: 'Older release', artist },
          ],
        }),
    );
    const catalog = await client.search('deezer:artist:17', 'deezer');
    const sections = artistReleaseSections(catalog.albums, ({ releaseType }) =>
      releaseType ? [releaseType] : [],
    );

    expect(
      sections.map(({ title, data }) => [
        title,
        data.map(({ target }) => target),
      ]),
    ).toEqual([
      ['Albums', ['deezer:album:1', 'deezer:album:4']],
      ['Singles & EPs', ['deezer:album:2', 'deezer:album:3']],
    ]);
  });
});
