import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type {
  Album,
  Artist,
  ProviderAlbum,
  ProviderTrack,
  QueueSong,
} from '@cove/core';
import type { RootStackParams } from '../../app/navigation-types';

export function mediaLinks(
  navigation: Pick<NativeStackNavigationProp<RootStackParams>, 'navigate'>,
) {
  const links = {
    libraryArtist(title: string, id?: string) {
      if (title && title !== 'Unknown artist')
        return () =>
          navigation.navigate('Artist', { id: id || undefined, title });
    },
    artist(name: string, id?: string, target?: string) {
      if (target)
        return () =>
          navigation.navigate('ProviderArtist', { artist: { name, target } });
      if (id) return () => navigation.navigate('Artist', { id, title: name });
    },
    album(title: string, id?: string, provider?: ProviderAlbum) {
      if (provider)
        return () => navigation.navigate('ProviderAlbum', { album: provider });
      if (id) return () => navigation.navigate('Album', { id, title });
    },
  };
  return {
    ...links,
    song(
      song: QueueSong,
      track: ProviderTrack | undefined = song.providerPlayback?.track,
    ) {
      const { album, artist, albumId, artistId } = song;
      return {
        album: links.album(
          album,
          albumId,
          track?.albumTarget
            ? {
                target: track.albumTarget,
                provider: track.provider,
                title: track.album || album,
                artist: track.artist,
                artwork: track.artwork,
                artistTarget: track.artistTarget,
              }
            : undefined,
        ),
        artist:
          track?.artistTarget || song.providerPlayback
            ? links.artist(
                track?.artist ?? artist,
                artistId,
                track?.artistTarget,
              )
            : links.libraryArtist(artist, artistId),
      };
    },
  };
}

type MediaTarget =
  | { song: QueueSong; providerTrack?: ProviderTrack }
  | { artist: Artist }
  | { album: Album }
  | { providerAlbum: ProviderAlbum };

export function mediaHeading(
  target: MediaTarget,
  links: ReturnType<typeof mediaLinks>,
  albumArtistId?: string,
) {
  if ('artist' in target) {
    const { name, id } = target.artist;
    return {
      title: name,
      titleLink: links.libraryArtist(name, id),
      query: name,
    };
  }
  if ('album' in target) {
    const { name, id, artist, artistId } = target.album;
    return {
      title: name,
      artist,
      titleLink: links.album(name, id),
      artistLink: links.libraryArtist(artist, artistId ?? albumArtistId),
      query: `${artist} ${name}`,
    };
  }
  if ('providerAlbum' in target) {
    const { title, artist, artistTarget } = target.providerAlbum;
    return {
      title,
      artist,
      titleLink: links.album(title, undefined, target.providerAlbum),
      artistLink: links.artist(artist, undefined, artistTarget),
      query: `${artist} ${title}`,
    };
  }
  const { title, artist } = target.song;
  const destinations = links.song(target.song, target.providerTrack);
  return {
    title,
    artist,
    titleLink: destinations.album,
    artistLink: destinations.artist,
    query: artist && artist !== 'Unknown artist' ? `${artist} ${title}` : title,
  };
}
