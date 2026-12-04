import { expect, it } from 'vitest';
import { songSchema } from '@cove/core';
import { audioQuality } from './audio-quality';

const song = songSchema.parse({
  id: 'song',
  title: 'Title',
  duration: 100,
  suffix: 'flac',
  bitRate: 900,
  samplingRate: 44100,
});

it('formats the original file properties and identifies source metadata for server defaults', () => {
  expect(audioQuality(song, 'original')).toBe('FLAC · 900 kbps · 44.1 kHz');
  expect(audioQuality(song, 'server')).toBe(
    'FLAC · 900 kbps · 44.1 kHz (source)',
  );
});

it('reports the local rendition when playback prefers it to the streaming preference', () => {
  expect(
    audioQuality(song, 'high', {
      song,
      file: 'audio.mp3',
      quality: 'data-saver',
      bytes: 1_600_000,
    }),
  ).toBe('MP3 · ~128 kbps');
});
