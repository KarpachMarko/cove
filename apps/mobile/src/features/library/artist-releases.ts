export function artistReleaseSections<T>(
  releases: readonly T[],
  releaseTypes: (release: T) => readonly string[],
) {
  const albums: T[] = [];
  const singlesAndEPs: T[] = [];
  for (const release of releases) {
    const isSingleOrEP = releaseTypes(release).some((type) =>
      ['single', 'ep'].includes(type.trim().toLowerCase()),
    );
    (isSingleOrEP ? singlesAndEPs : albums).push(release);
  }
  return [
    { title: 'Albums', data: albums },
    { title: 'Singles & EPs', data: singlesAndEPs },
  ].filter(({ data }) => data.length > 0);
}
