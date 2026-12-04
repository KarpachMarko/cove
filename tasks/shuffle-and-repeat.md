# Shuffle and repeat during playback

Now Playing and Queue have shuffle and repeat controls. The existing Play and Shuffle entry points still start listening sessions.

- Shuffle changes upcoming tracks and keeps earlier entries and the active track in place. Turning shuffle off restores the original order of the remaining entries. Play Next and Play Last are recorded in that original order as well. Manual reorders made while shuffle is on apply to the shuffled order.
- Repeat cycles through Off, All, and One. Repeat One uses the native player. Repeat All uses native wrapping when the native playlist covers the full queue. For a shorter native playlist, Cove wraps at the end of the complete logical queue.
- Cove restores the modes with the saved queue. Starting a new queue uses its Play or Shuffle setting and keeps the selected repeat mode.

## Resume here

The shuffle and repeat work is uncommitted on top of `405a002`. That commit already includes the queue redesign and playback position restoration.

1. **Android media session crash.** On an Android 12 phone, restore a large All Songs queue paused near the end of a track, toggle shuffle, cycle repeat to One, and press Play. The debug build with Media3 1.9.1 crashed in `MediaUtils.mergePlayerInfo`. The update referenced index 9 while the media controller still had a seven-item timeline. The existing Expo Audio patch now pins Media3 1.11.1, which includes [AndroidX's timeline merge fix](https://developer.android.com/jetpack/androidx/releases/media3#1.11.0). The pnpm install succeeded. The updated debug APK built successfully at `apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`. Installation and phone verification are pending. The build log is `/tmp/cove-modes-media3-android.log` on this machine.
2. **Cold All Songs shuffle and checkpoint order.** The cold path starts with a random seed and pages in the rest of the library. Later pages add occurrence keys to the original order before any deferred Play Last entries. Incoming tracks are shuffled according to the current mode. On device, exercise switching modes while paging, Play Last, and a checkpoint round trip after pagination.
3. **Device acceptance.** Install the debug APK in place, keeping app data. Rebuild if native changes have been made since this build. Verify Repeat One rolls back to the start of the same track and Repeat All wraps a complete queue, including after jumping to a late entry. Check toggling shuffle leaves the current track playing at its existing position, shuffle off restores the remaining order, and restart restores the modes, track, and position. Native background wrapping during pagination, very short tracks, and native iOS playback still need coverage.

Verified on Android 12 before the crash: tapping the fourth queue row started that track and preserved queue order. Force-stopping and reopening restored the same track paused at 17.844 seconds. In the new controls, enabling shuffle changed upcoming tracks and preserved the selected track and timecode. Both repeat icons changed state. The earlier `pnpm check` passed with 72 tests and one skipped, and the iOS JavaScript bundle exported before the Media3 change.
