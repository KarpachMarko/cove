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

it('sorts each section newest first with precise dates before partial dates and stable ties', () => {
  const releases = [
    { name: 'Unknown' },
    { name: 'Year', date: '2025' },
    { name: 'Month', date: '2025-03' },
    { name: 'First', date: '2025-03-05' },
    { name: 'Bad', date: '2026-02-31' },
    { name: 'Second', date: '2025-03-05' },
    { name: 'Old', date: 2023 },
    { name: 'Undated single', type: 'single' },
    { name: 'EP', type: 'ep', date: '2024-12' },
    { name: 'Single', type: 'single', date: { year: 2025, month: 1 } },
  ];
  const sections = artistReleaseSections(
    releases,
    (r) => [r.type ?? 'album'],
    (r) => r.date,
  );
  expect(sections.map((s) => s.data.map((r) => r.name))).toEqual([
    ['First', 'Second', 'Month', 'Year', 'Old', 'Unknown', 'Bad'],
    ['Single', 'EP', 'Undated single'],
  ]);
});
