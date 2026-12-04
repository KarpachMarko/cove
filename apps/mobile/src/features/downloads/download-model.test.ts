import { describe, expect, it } from 'vitest';
import { downloadSchema, isAudioHeader } from './download-model';
const bytes = (text: string) => new TextEncoder().encode(text);
describe('download validation', () => {
  it.each([
    '{"subsonic-response":{"status":"failed"}}',
    '<html>Sign in</html>',
    '<?xml version="1.0"?>',
    '',
  ])('rejects error payload %s', (payload) => {
    expect(isAudioHeader(bytes(payload))).toBe(false);
  });
  it.each(['ID3', 'fLaC', 'OggS', 'RIFF1234WAVE', '1234ftypM4A '])(
    'recognizes audio container %s',
    (payload) => {
      expect(isAudioHeader(bytes(payload))).toBe(true);
    },
  );
  it('accepts MPEG frame sync', () => {
    expect(isAudioHeader(new Uint8Array([0xff, 0xfb, 0x90]))).toBe(true);
  });
  it('rejects unsafe file names and invalid sizes', () => {
    const copy = {
      song: { id: 'song', title: 'Title' },
      quality: 'original',
      file: '../../credentials',
      bytes: 42,
    };
    expect(downloadSchema.safeParse(copy).success).toBe(false);
    expect(
      downloadSchema.safeParse({
        ...copy,
        file: 'b1947c7a-1111-4111-8111-111111111111.flac',
        bytes: 0,
      }).success,
    ).toBe(false);
  });
});
