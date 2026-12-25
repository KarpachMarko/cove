# Android device development on this computer

## Installed toolchain

Cove's Android toolchain is installed on the Omarchy Linux host:

- ADB and Android USB rules from the Arch `android-tools` / `android-udev` packages.
- OpenJDK 17 (`/usr/lib/jvm/java-17-openjdk`).
- Android SDK under `~/Android/Sdk`, including command-line tools and platform tools.
- Android SDK platform 37.0, Build Tools 37.0.0, NDK 27.1.12297006, and CMake 3.22.1, matching the installed Expo/React Native project.
- The project's Gradle 9.4.1 wrapper; a separate system Gradle installation is unnecessary.

Shell configuration in `~/.config/cove/android-env.sh` exports `ANDROID_HOME`, `JAVA_HOME`, and the SDK command paths. It is sourced from `~/.bashrc` before the interactive-shell guard, so new interactive and login shells can use the same toolchain. Existing terminals can load it with:

```sh
source ~/.config/cove/android-env.sh
```

The SDK platform's current Google package identifier is `platforms;android-37.0` (including `.0`). The command-line tools archive was checked against Google's published SHA-256 before extraction. SDK licenses were accepted during installation. Android Studio, emulator images, and system-wide Gradle are not required for the USB device workflow below.

## Verification

The ARM64 `:app:assembleDebug` build completed successfully (481 tasks). The generated debug APK passed signature verification and identifies as `app.cove.music`. Java, ADB, CMake, and NDK Clang executables were checked. ADB started normally; no Android phone was connected at the time of setup. This confirms build readiness, not on-device app behavior.

## Build a release APK without a device

From the repository root, run `pnpm install --frozen-lockfile` once, then run:

```sh
pnpm android:apk
```

The script applies the current Expo configuration without clearing the Android project and builds an ARM64 APK at
`apps/mobile/android/app/build/outputs/apk/release/app-release.apk`.
It bundles JavaScript and requires no phone, emulator, or running Metro server.
The default release configuration uses the debug signing key for local testing.

## Connect the phone

1. Enable Developer options on the Android phone, then enable **USB debugging**.
2. Connect it using a USB cable that supports data. Unlock the phone.
3. Accept **Allow USB debugging** on the phone. Confirm the computer's key only on your own device.
4. Check the connection:

```sh
adb devices -l
```

A ready phone appears with status `device`. `unauthorized` means the phone still needs to approve the debugging key. If the list is empty, check the cable and USB debugging setting. If access is denied, reconnect the phone and sign out/in once to apply the newly added `adbusers` group membership. Do not run ADB as root.

## Build and run Cove

From this repository's root:

```sh
pnpm install --frozen-lockfile
pnpm android --device
```

Expo prompts for the connected device, builds the native development app, installs it, and starts Metro. Generated Android files live in the ignored `apps/mobile/android/` directory; the source of truth remains `apps/mobile/app.config.ts`.

For later sessions with the development app already installed:

```sh
adb reverse tcp:8081 tcp:8081
pnpm start --localhost
```

Open Cove's development app on the phone and select the local development server. USB port forwarding allows Metro access without sharing a Wi-Fi network.

The native build can be verified without connecting a device:

```sh
cd apps/mobile/android
./gradlew :app:assembleDebug -PreactNativeArchitectures=arm64-v8a --max-workers=2 --no-daemon -Dorg.gradle.parallel=false
```

This builds for an ARM64 Android phone. The actual device's architecture is selected by Expo when running with `--device`. The worker limit keeps the initial native compilation manageable on this host's memory budget. The generated debug APK is under `app/build/outputs/apk/debug/` and requires Metro for JavaScript during development.

Native build success does not validate playback or service integration. Follow [the device acceptance checklist](validation.md) once a phone is connected.

## Test car media

Rebuild the Android app to include its media browser service. Open Cove on the
phone and connect to Navidrome before opening Cove in Android Auto. After a
force-stop or process restart, open Cove on the phone again to restore the
connection and queue. For a sideloaded build, Android Auto's developer settings
may require **Unknown sources**. See [Google's Android Auto testing guide](https://developer.android.com/training/cars/testing#unknown-sources).

- Open **Queue** in Cove's car browse menu. Select a track farther down the queue
  and check that Cove jumps to that entry on the phone. For larger queues,
  **Next page** opens the next group of tracks.
- Open **Playlists** and **Library**. Select a song in an album or playlist and
  verify the collection becomes the playing queue, including repeated tracks.
- Test with the phone locked and Cove in the background. Check play/pause,
  switching tracks, and reopening the queue after changing it on the phone.
- For a Bluetooth-only stereo, open Cove on the phone and start a playlist
  with several tracks. Reconnect Bluetooth after installing a build that
  changes media discovery. Check the stereo's Now Playing list and its
  **Search** or **Browse folder** menu separately. Select a track from each and
  verify Cove plays it.

On the Galaxy Z Fold6 running Samsung build `CP2A.260605.016.F956BXXU4EZJC`,
the phone's Bluetooth service restricts both AVRCP folder browsing and the
Now Playing queue to a built-in list of app packages. Samsung Music is on the
list. In the device test, Android's media session reported 12 Cove queue items
and the Bluetooth service reported a single current item. Android Auto
connects to Cove's media browser separately from this Bluetooth restriction.

## Compare phone playback on a Galaxy Watch

After Android prebuild, run the playback control tests locally without a phone.

```sh
cd apps/mobile/android
./gradlew :expo-audio:testDebugUnitTest --tests '*Watch*Test' --max-workers=2
```

Use the watch's Media Controller in phone mode. Pause YouTube, start a track
in Cove and check which app the watch shows. Repeat with the same track in
Wavio. Keep the phone's audio output and watch connection unchanged.

With Cove selected, lock the phone and check these controls from the watch.

- Tap Play and check that the watch switches to Pause as playback starts.
  Tap Pause and check that Play returns and the clock stops. Resume from
  the same position, then repeat after changing tracks.
- While paused, select a nonadjacent track in Now Playing. Playback should
  start on that entry. Select another track during playback, then check
  previous and next against the original queue order.
- Include a song twice and select the second occurrence. The following
  track should be the one after that occurrence.

To trace direct controller connections, enable logging before starting Cove
and leave the second command running during the test.

```sh
adb shell setprop log.tag.CoveMedia DEBUG
adb logcat -T 1 -s CoveMedia:D
```

In a second terminal, check Android's session order and playback state while
each player is playing. The filter excludes track titles and stream URLs.

```sh
adb shell dumpsys media_session | grep -E 'Media button session|package=|active=|state=PlaybackState' | cut -d, -f1
```

A connected controller with `trusted=false` outside Cove and the verified car
clients should be able to play, pause, seek, skip and select a queue entry by
index or by its published media ID, even before browsing the Queue folder.
Browse **Library**, **Playlists** and **Queue**. Check that **Next page** reaches
tracks beyond the loaded timeline and queue subscriptions receive updates.
Verify that unknown IDs, arbitrary stream URLs and attempts to replace the
queue are rejected. Starting a new collection from Library or Playlists
remains limited to Cove, trusted clients and verified car clients.
A watch can also use a phone service that observes Android sessions without
connecting directly to Cove, so an empty log alone is inconclusive.

Stop logcat with Ctrl+C and disable the trace after testing.

```sh
adb shell setprop log.tag.CoveMedia INFO
```
