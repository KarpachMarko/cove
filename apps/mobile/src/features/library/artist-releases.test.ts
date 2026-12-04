import { describe, expect, it } from 'vitest';
import { artistReleaseSections } from './artist-releases';

describe('artist release sections', () => {
  it('groups tagged singles and EPs and keeps the original order in each section', () => {
    const releases = [
      { title: 'Untyped' },
      { title: 'First single', types: ['Single', 'Live'] },
      { title: 'Album', types: ['album'] },
      { title: 'EP', types: ['ep'] },
    ];
    const sections = artistReleaseSections(
      releases,
      ({ types }) => types ?? [],
    );
    expect(sections).toEqual([
      { title: 'Albums', data: [releases[0], releases[2]] },
      { title: 'Singles & EPs', data: [releases[1], releases[3]] },
    ]);
  });

  it('omits empty sections', () => {
    expect(artistReleaseSections(['single'], () => ['single'])).toEqual([
      { title: 'Singles & EPs', data: ['single'] },
    ]);
  });
});
