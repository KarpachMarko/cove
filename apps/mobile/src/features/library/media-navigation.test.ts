import { describe, expect, it, vi } from 'vitest';
import { mediaHeading, mediaLinks } from './media-navigation';

const album = {
  id: 'release',
  name: 'Blue',
  artist: 'Cove',
  artistId: 'artist',
  songCount: 1,
};
const song = {
  id: 'song',
  title: 'Tides',
  album: album.name,
  albumId: album.id,
  artist: album.artist,
  artistId: album.artistId,
  duration: 200,
};

describe('media drawer navigation', () => {
  it('links the song title to its album and the artist to their library page', () => {
    const navigate = vi.fn();
    const heading = mediaHeading({ song }, mediaLinks({ navigate }));
    expect(heading.query).toBe('Cove Tides');
    heading.titleLink?.();
    heading.artistLink?.();
    expect(navigate.mock.calls).toEqual([
      ['Album', { id: 'release', title: 'Blue' }],
      ['Artist', { id: 'artist', title: 'Cove' }],
    ]);
  });
  it('retains the album and artist provider search queries', () => {
    const links = mediaLinks({ navigate: vi.fn() });
    expect(mediaHeading({ album }, links).query).toBe('Cove Blue');
    expect(
      mediaHeading(
        { artist: { id: 'artist', name: 'Cove', albumCount: 1 } },
        links,
      ).query,
    ).toBe('Cove');
  });
  it('opens the provider release and artist when a provider row has a library match', () => {
    const navigate = vi.fn();
    const providerTrack = {
      ...song,
      provider: 'deezer' as const,
      target: 'deezer:track:1',
      albumTarget: 'deezer:album:2',
      artistTarget: 'deezer:artist:3',
    };
    const heading = mediaHeading(
      { song, providerTrack },
      mediaLinks({ navigate }),
    );
    heading.titleLink?.();
    heading.artistLink?.();
    expect(navigate).toHaveBeenCalledWith('ProviderAlbum', {
      album: expect.objectContaining({
        target: providerTrack.albumTarget,
        title: 'Blue',
      }),
    });
    expect(navigate).toHaveBeenCalledWith('ProviderArtist', {
      artist: { target: providerTrack.artistTarget, name: 'Cove' },
    });
  });
  it('omits unsupported links for missing metadata', () => {
    const heading = mediaHeading(
      {
        song: {
          ...song,
          artist: 'Unknown artist',
          artistId: undefined,
          albumId: undefined,
        },
      },
      mediaLinks({ navigate: vi.fn() }),
    );
    expect(heading.titleLink).toBeUndefined();
    expect(heading.artistLink).toBeUndefined();
    expect(heading.query).toBe(song.title);
  });
});
