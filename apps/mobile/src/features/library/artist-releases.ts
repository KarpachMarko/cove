import type { Album } from '@cove/core';

// Partial dates precede unknown dates, but follow more precise dates in the same period.
function dateKey(date: Album['releaseDate'] | number) {
  if (!date) return 0;
  if (typeof date === 'string') {
    const parts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(date.trim());
    if (!parts) return 0;
    return dateKey({
      year: Number(parts[1]),
      month: Number(parts[2] ?? 0),
      day: Number(parts[3] ?? 0),
    });
  }
  const {
    year,
    month = 0,
    day = 0,
  } = typeof date === 'number' ? { year: date } : date;
  if (
    year < 1 ||
    month < 0 ||
    month > 12 ||
    day < 0 ||
    (day && (!month || day > new Date(Date.UTC(year, month, 0)).getUTCDate()))
  )
    return 0;
  return year * 10000 + month * 100 + day;
}

export function artistReleaseSections<T>(
  releases: readonly T[],
  releaseTypes: (release: T) => readonly string[],
  date: (release: T) => Album['releaseDate'] | number = () => undefined,
) {
  const albums: T[] = [];
  const singlesAndEPs: T[] = [];
  for (const release of releases) {
    const isSingleOrEP = releaseTypes(release).some((type) =>
      ['single', 'ep'].includes(type.trim().toLowerCase()),
    );
    (isSingleOrEP ? singlesAndEPs : albums).push(release);
  }
  const newestFirst = (a: T, b: T) => dateKey(date(b)) - dateKey(date(a));
  albums.sort(newestFirst);
  singlesAndEPs.sort(newestFirst);
  return [
    { title: 'Albums', data: albums },
    { title: 'Singles & EPs', data: singlesAndEPs },
  ].filter(({ data }) => data.length > 0);
}
