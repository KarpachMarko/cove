import { libraryMatch } from '@cove/core';
import type { ProviderAlbum, ProviderTrack, QueueSong, Song } from '@cove/core';

type Recording = { track: ProviderTrack; match?: Song };

export function playable({ track, match }: Recording) {
  return !!match || track.readable !== false;
}

export function albumRows(
  album: ProviderAlbum,
  tracks: readonly ProviderTrack[],
  songs: readonly Song[],
) {
  return tracks
    .map((item) => {
      const track = {
        ...item,
        album: item.album || album.title,
        artwork: item.artwork || album.artwork,
        albumTarget: album.target,
      };
      return { track, match: libraryMatch(track, songs) };
    })
    .sort(
      ({ track: a }, { track: b }) =>
        (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
        (a.trackNumber ?? Number.MAX_SAFE_INTEGER) -
          (b.trackNumber ?? Number.MAX_SAFE_INTEGER),
    );
}

export function recordingSong(
  { track, match }: Recording,
  makeSong: (track: ProviderTrack) => QueueSong,
): QueueSong {
  return match ?? makeSong(track);
}

export function providerQueue(
  rows: readonly Recording[],
  makeSong: (track: ProviderTrack) => QueueSong,
  selected = 0,
) {
  const songs: QueueSong[] = [];
  let start = 0;
  rows.forEach((row, index) => {
    if (!playable(row)) return;
    if (index === selected) start = songs.length;
    songs.push(recordingSong(row, makeSong));
  });
  return { songs, start };
}
