import type { Song, StreamQuality } from '@cove/core';
import type { Download } from '../downloads/download-model';

export function audioQuality(
  song: Song,
  quality: StreamQuality,
  local?: Download,
) {
  const localFormat = local?.file.split('.').at(-1)?.toUpperCase();
  const originalFormat = song.suffix?.toUpperCase();
  if (!local && (quality === 'high' || quality === 'data-saver'))
    return `MP3 · up to ${quality === 'high' ? 320 : 128} kbps`;

  if (
    local &&
    (local.quality !== 'original' || localFormat !== originalFormat)
  ) {
    const bitrate = song.duration
      ? Math.round((local.bytes * 8) / (song.duration * 1000))
      : undefined;
    return [localFormat, bitrate && `~${bitrate} kbps`]
      .filter(Boolean)
      .join(' · ');
  }
  const details = [
    localFormat ?? originalFormat,
    song.bitRate && `${song.bitRate} kbps`,
    song.samplingRate && `${song.samplingRate / 1000} kHz`,
  ]
    .filter(Boolean)
    .join(' · ');
  return details && !local && quality === 'server'
    ? `${details} (source)`
    : details;
}
