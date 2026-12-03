# Offline library and downloads

Cove persists a device-wide streaming quality preference for new Navidrome queues. The separate download preference, durable downloads, and offline library are still open.

## First release

1. Add a private media store and a versioned SQLite index keyed by the local account ID, song ID, and rendition. Reserve a random, non-secret account ID when the Navidrome session is created and upgrade existing sessions on restore. Keep tokens, authenticated URLs, and download task state that embeds credentials out of the media index. Exclude redownloadable files from Android and iOS device backups.
2. Add **Download** and **Remove download** to the song action drawer. Add **Downloaded** to Library with play, shuffle, storage usage, and per-song progress and failures. Render downloaded metadata from local queries with `networkMode: 'always'` so a cold launch in airplane mode works.
3. Add a separate **Download quality** setting with Original, up to 320 kbps MP3, and up to 128 kbps MP3. Verify current and supported older Navidrome releases honor `format=raw` and transcoded downloads for the chosen server settings. Changing quality should apply to future downloads. Provide an explicit action to replace existing copies.
4. Stream downloads into a temporary file with a small concurrency limit. Reject redirects and error documents, including a Subsonic JSON error returned with HTTP 200. Enforce an available-space reserve, validate the resulting audio, then publish the file and manifest. Reconcile interrupted writes and missing files on startup. Cancel work and remove account files when disconnecting. Prefer verified local files when building a playback source and handle files removed while a queue is active.
5. Start with foreground downloads. Test before adding native background continuation. Android and iOS handle process death differently, so test process recreation and transfer recovery on both.

[Expo FileSystem](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) · [Expo SQLite](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/) · [Navidrome download API compatibility](https://www.navidrome.org/docs/developers/subsonic-api/)

## Automatic downloads

Default to Off. Let the listener select playlists and default background transfers to unmetered connections. Reconcile playlist membership only after a successful refresh. Keep a reference for each playlist that needs a song and a separate manual pin. Honor a storage limit, show skipped transfers, and retry transient failures with backoff. Add a small queue integration before expanding to recently added or favorite albums.

Verify relaunch in airplane mode, account changes, cancellation mid-file, low storage, corrupt payloads, duplicate tracks across playlists, and loss of Wi-Fi during batch downloads. A production background release depends on recovering transfers and credentials safely across process death.

[Android persistent work](https://developer.android.com/develop/background-work/background-tasks/persistent) · [iOS background downloads](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background)
