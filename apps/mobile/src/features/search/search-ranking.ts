export type SearchFields = {
  title: string;
  artist?: string;
  album?: string;
};

function normalize(text: string) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function score(query: string, terms: string[], fields: SearchFields) {
  const title = normalize(fields.title);
  const artist = normalize(fields.artist ?? '');
  const album = normalize(fields.album ?? '');
  if (title === query) return 100;
  if ([title + ' ' + artist, artist + ' ' + title].includes(query)) return 95;
  if (title.startsWith(query + ' ')) return 90;
  if ((' ' + title + ' ').includes(' ' + query + ' ')) return 85;

  const titleWords = title.split(' ');
  const allWords = [...titleWords, ...artist.split(' '), ...album.split(' ')];
  const titleHits = terms.filter((term) =>
    titleWords.some((word) => word.startsWith(term)),
  ).length;
  const totalHits = terms.filter((term) =>
    allWords.some((word) => word.startsWith(term)),
  ).length;
  if (titleHits === terms.length) return 75;
  if (titleHits > 0 && totalHits === terms.length)
    return 65 + (titleHits / terms.length) * 5;
  if (title.includes(query)) return 60;
  if (artist === query || album === query) return 55;
  if (totalHits === terms.length) return 50;
  return (totalHits / terms.length) * 40 + (titleHits / terms.length) * 5;
}

export function rankSearchResults<T>(
  query: string,
  rows: readonly T[],
  fieldsFor: (row: T) => SearchFields,
  ties?: {
    recording?: SearchFields;
    sourceFor: (row: T) => string;
  },
): T[] {
  const normalized = normalize(query);
  if (!normalized) return [...rows];
  const terms = [...new Set(normalized.split(' '))];
  const artist = normalize(ties?.recording?.artist ?? '');
  const album = normalize(ties?.recording?.album ?? '');
  const sourcePositions = new Map<string, number>();
  return rows
    .map((row) => {
      const fields = fieldsFor(row);
      const relevance = score(normalized, terms, fields);
      const recordingMatch =
        Number(Boolean(artist) && normalize(fields.artist ?? '') === artist) *
          2 +
        Number(Boolean(album) && normalize(fields.album ?? '') === album);
      const group = ties
        ? JSON.stringify([ties.sourceFor(row), relevance, recordingMatch])
        : '';
      const position = sourcePositions.get(group) ?? 0;
      sourcePositions.set(group, position + 1);
      return { row, relevance, recordingMatch, position };
    })
    .sort(
      (a, b) =>
        b.relevance - a.relevance ||
        b.recordingMatch - a.recordingMatch ||
        a.position - b.position,
    )
    .map(({ row }) => row);
}
