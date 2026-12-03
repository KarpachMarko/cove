import { useMemo, useRef, useState } from 'react';
import { createAudioPlaylist, setAudioModeAsync } from 'expo-audio';
import type { AudioPlaylist, AudioPlaylistStatus } from 'expo-audio';
import type { AudioEngine, AudioStatus, AudioTrack } from './audio.types';

const emptyStatus: AudioStatus = {
  currentIndex: -1,
  currentTime: 0,
  duration: 0,
  playing: false,
  buffering: false,
  loaded: false,
  finished: false,
  failed: false,
};

function audioStatus(status: AudioPlaylistStatus): AudioStatus {
  return {
    currentIndex: status.trackCount ? status.currentIndex : -1,
    currentTime: status.currentTime,
    duration: status.duration,
    playing: status.playing,
    buffering: status.isBuffering,
    loaded: status.isLoaded,
    failed:
      ('hasError' in status && status.hasError === true) ||
      ('error' in status && Boolean(status.error)),
    finished:
      status.didJustFinish ||
      (!status.playing &&
        !status.isBuffering &&
        status.duration > 0 &&
        status.currentTime >= status.duration),
  };
}

function sourceFor(track: AudioTrack) {
  return { uri: track.uri, name: track.title, headers: track.headers };
}

export function useAudioEngine(): { engine: AudioEngine; status: AudioStatus } {
  const active = useRef<
    | {
        playlist: AudioPlaylist;
        unsubscribe: () => void;
        lockScreenActive: boolean;
      }
    | undefined
  >(undefined);
  const [status, setStatus] = useState(emptyStatus);

  const engine = useMemo<AudioEngine>(() => {
    function dispose() {
      const previous = active.current;
      if (!previous) return;
      active.current = undefined;
      previous.unsubscribe();
      previous.playlist.pause();
      previous.playlist.clearLockScreenControls();
      previous.playlist.destroy();
      previous.playlist.release();
    }

    function attach(playlist: AudioPlaylist) {
      dispose();
      const subscription = playlist.addListener(
        'playlistStatusUpdate',
        (event) => {
          if (active.current?.playlist === playlist)
            setStatus(audioStatus(event));
        },
      );
      active.current = {
        playlist,
        unsubscribe: () => subscription.remove(),
        lockScreenActive: false,
      };
      setStatus(audioStatus(playlist.currentStatus));
      return playlist;
    }

    return {
      prepare: () =>
        setAudioModeAsync({
          playsInSilentMode: true,
          shouldPlayInBackground: true,
          interruptionMode: 'doNotMix',
        }),
      load(tracks, startIndex) {
        const playlist = createAudioPlaylist({
          sources: tracks.map(sourceFor),
        });
        if (startIndex > 0) playlist.skipTo(startIndex);
        attach(playlist);
      },
      append(track) {
        const playlist = active.current?.playlist;
        if (playlist) playlist.add(sourceFor(track));
        else attach(createAudioPlaylist({ sources: [sourceFor(track)] }));
      },
      remove(index) {
        active.current?.playlist.remove(index);
      },
      insert(track, index) {
        const playlist = active.current?.playlist;
        if (playlist) playlist.insert(sourceFor(track), index);
        else attach(createAudioPlaylist({ sources: [sourceFor(track)] }));
      },
      move(track, from, to) {
        const playlist = active.current?.playlist;
        if (!playlist || from === to) return;
        playlist.remove(from);
        playlist.insert(sourceFor(track), to);
      },
      play() {
        active.current?.playlist.play();
      },
      pause() {
        active.current?.playlist.pause();
      },
      skipTo(index) {
        active.current?.playlist.skipTo(index);
      },
      next() {
        active.current?.playlist.next();
      },
      previous() {
        active.current?.playlist.previous();
      },
      async seek(seconds) {
        await active.current?.playlist.seekTo(seconds);
      },
      currentIndex: () => active.current?.playlist.currentIndex ?? -1,
      metadata(track) {
        const session = active.current;
        if (!session) return;
        const metadata = {
          title: track.title,
          artist: track.artist,
          albumTitle: track.album,
          artworkUrl: track.artwork,
        };
        if (session.lockScreenActive)
          session.playlist.updateLockScreenMetadata(metadata);
        else {
          session.playlist.setActiveForLockScreen(true, metadata);
          session.lockScreenActive = true;
        }
      },
      stop: dispose,
    };
  }, []);

  return { engine, status };
}
