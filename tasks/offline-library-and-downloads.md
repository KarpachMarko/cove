# Offline library and downloads

Foreground manual and automatic downloads are implemented locally. Native background continuation remains open.

## Implemented first release

- Private `Documents/cove-offline` store with a versioned SQLite index. Sessions reserve a random local account ID, including migration on restore. The index contains song metadata, file IDs, requested quality, and byte counts; credentials and authenticated URLs stay out of it.
- Song drawer actions: Download, Cancel download, Replace download, and Remove download. Library → Downloaded has local metadata, play/shuffle, indexed storage usage, progress, failure status and retry.
- Separate Download quality radio setting: Original (`format=raw`), up to 320 kbps MP3 and up to 128 kbps MP3. Uses the existing Navidrome stream API to support transcoded copies. Quality changes apply to future downloads; replacement is explicit and preserves the previous copy on transfer failure.
- One foreground transfer at a time; stream bytes into a temporary file. Reject redirects, non-200 responses, unrecognized audio headers (including JSON/XML/HTML errors), known-length truncation, and transfers that encroach on a 100 MiB free-space reserve. Abort a transfer after 60 seconds without progress. Publish files before indexing them.
- On startup, remove interrupted/unindexed files and reconcile missing or differently sized files. Failed/interrupted transfers remain retryable without persisting request URLs. Local credential and index queries use `networkMode: 'always'`; index loading precedes playback restoration so airplane-mode launches can use downloaded songs.
- Prefer existing downloaded files whenever building a Navidrome playback source. Removing/replacing a copy retires its file until the next launch so native queues that already refer to it remain readable. The Downloaded screen explains this delayed space reclamation. Disconnect cancels transfers and deletes active and retired account files.
- Native config plugin excludes the media directory from iOS backups and Android cloud/device transfer rules, preserving SecureStore exclusions. Requires a native rebuild with the new `expo-sqlite` module.

## Verification and release limits

Automated tests cover error payloads, audio signatures, complete publication and restart, private manifests, account isolation, cancellation before and during transfer, failed replacement, low space, missing files, partial cleanup, failed-job recovery, and deferred deletion. Tests use actual SQLite via Node and streamed responses with a filesystem adapter; they do not replace native device testing.

`pnpm check` passed with 106 tests and one skipped. Expo dependency compatibility passed, Android/iOS Hermes bundles exported, and the Android debug APK built and was installed/launched on the connected Android phone. The local index initialized and Downloaded navigation appeared. No live transfer or airplane-mode playback test was completed.

Still verify on Android and iOS: download each quality from current and older supported Navidrome releases, terminate during transfer, relaunch offline and seek/advance through a downloaded queue, disconnect offline, and validate backup exclusion. Audio validation checks container signatures and transport completeness; full decode/integrity validation is not yet implemented. Cover artwork is not downloaded. Bulk manual playlist downloads, native background continuation, and a streaming byte cache remain separate work.

## Automatic downloads

Automatic downloads are off by default. From **Settings → Automatic downloads**, select the whole library or any combination of Navidrome albums, artists, and playlists. Whole-library mode disables individual selection while preserving the previous selections. Settings are scoped to the connected account. The network policy applies to manual and automatic transfers and defaults to unmetered Wi-Fi or Ethernet.

Cove refreshes selected sources while in the foreground and skips files that are already saved. It rechecks the network before each transfer and stops active transfers when the network no longer qualifies. Turning off automatic downloads or removing a source keeps existing files. A track removed manually can be downloaded again if it is still covered by an enabled rule. Per-source storage quotas and background scheduling remain follow-ups.

Verify Wi-Fi to cellular transitions, account changes, duplicate tracks across sources, and the behavior of very large libraries on both devices. A production background release depends on recovering transfers and credentials safely across process death.

[Android persistent work](https://developer.android.com/develop/background-work/background-tasks/persistent) · [iOS background downloads](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background)
