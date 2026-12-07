import { ServiceError, type NavidromeClient, type Song } from '@cove/core';

function fileStem(path: string) {
  return path.replace(/\.[^./]+$/, '');
}

function matchFile(original: Song, songs: Song[]) {
  if (!original.path) return undefined;
  const stem = fileStem(original.path);
  const matches = songs.filter(({ path }) => path && fileStem(path) === stem);
  return matches.length === 1 ? matches[0] : undefined;
}

function missing(error: unknown) {
  if (error instanceof ServiceError && error.status === 404) return undefined;
  throw error;
}

export async function indexedReplacement(
  library: Pick<NavidromeClient, 'song' | 'album' | 'search'>,
  original: Song,
  signal: AbortSignal,
  replacementTitle?: string,
) {
  const sameId = await library.song(original.id, signal).catch(missing);
  if (sameId) return sameId;

  if (original.albumId) {
    const album = await library.album(original.albumId, signal).catch(missing);
    const songs = album?.song ?? [];
    const byFile = matchFile(original, songs);
    if (byFile) return byFile;

    // Older servers can omit the path. Only migrate on a unique album-track match.
    const byTrack = songs.filter(
      (candidate) =>
        candidate.title === original.title &&
        candidate.artist === original.artist &&
        candidate.track === original.track &&
        candidate.discNumber === original.discNumber,
    );
    if (byTrack.length === 1 && (!original.path || !byTrack[0]?.path))
      return byTrack[0];
  }

  if (!original.path) return undefined;
  const results = await library.search(
    replacementTitle || original.title,
    0,
    signal,
  );
  return matchFile(original, results.song);
}
