export type AudioMetadata = {
  mediaId?: string;
  title: string;
  artist: string;
  album: string;
  artwork?: string;
};
export type AudioTrack = {
  mediaId?: string;
  duration?: number;
  uri: string;
  title: string;
  artist?: string;
  album?: string;
  headers?: Record<string, string>;
};
export type AudioStatus = {
  currentIndex: number;
  currentTime: number;
  duration: number;
  playing: boolean;
  buffering: boolean;
  loaded: boolean;
  failed: boolean;
  finished: boolean;
};
export interface AudioEngine {
  prepare(): Promise<void>;
  load(tracks: readonly AudioTrack[], startIndex: number): void;
  replaceUpcoming(currentIndex: number, tracks: readonly AudioTrack[]): boolean;
  append(track: AudioTrack): void;
  insert(track: AudioTrack, index: number): void;
  remove(index: number): void;
  move(track: AudioTrack, from: number, to: number): void;
  play(): void;
  pause(): void;
  setLoop(mode: 'none' | 'all' | 'single'): void;
  skipTo(index: number): void;
  next(): void;
  previous(): void;
  seek(seconds: number): Promise<void>;
  currentIndex(): number;
  metadata(track: AudioMetadata): void;
  stop(): void;
}
