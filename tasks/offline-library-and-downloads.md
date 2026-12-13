# Offline library and downloads

## Browse, search, and play offline

- Make downloaded music accessible through the normal Library, album, song, and Search screens. Build the offline catalog from the account's persisted download metadata and include artist and playlist views wherever their metadata is available locally.
- Make downloaded albums open and show the playable tracks after a cold launch in airplane mode, including partially downloaded albums. Allow local tracks to play and queue from album, song, and search results. Search local titles, artists, and albums without waiting for Navidrome or ZenSync.
- Show an offline availability message for media and actions that need a connection. Recover online browse and search results after reconnecting, and keep cached metadata and downloaded files scoped to the connected account.
- On Android and iOS, verify cold launch, loss of connectivity while browsing, airplane mode with partially downloaded and empty libraries, and reconnection. Check that offline playback can seek and advance through a downloaded queue.

## Remaining download work

- Verify each download quality against current and older supported Navidrome releases. On Android and iOS, test termination mid-transfer, Wi-Fi to cellular changes, duplicate tracks across automatic sources, large libraries, switching accounts, disconnecting offline, and backup exclusion.
- Add native background continuation with safe transfer and credential recovery after process death. [Android persistent work](https://developer.android.com/develop/background-work/background-tasks/persistent) · [iOS background downloads](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background)
- Add bulk manual playlist downloads, per-source storage quotas, and offline cover artwork. Evaluate full audio integrity validation for downloads in addition to the current container and length checks.
