# Offline device and server validation

- On Android and iOS, cold launch in airplane mode with empty and partial downloads. Open albums, artists, playlists, and Search. Check local covers, queue order, seeking, track advancement, connection loss while browsing, and recovery after reconnecting.
- Verify every download quality against current and older supported Navidrome releases. Test Wi-Fi to cellular changes, duplicate tracks across capped sources, large libraries, switching accounts, disconnecting offline, and backup exclusion.
- Terminate during a manual playlist download. Check scheduled recovery after the OS grants background time and secure storage becomes accessible. Test expiration, revoked credentials, cancellation, and account changes. Transfers currently restart from the beginning. Measure whether large tracks need resumable range requests or dedicated native transfers.
- Check files with correct headers and lengths but corrupt audio frames. Full decoding would add CPU and battery use for every track. Benchmark it against playback-time error handling before enabling it. A checksum can verify exact bytes when the server supplies a digest for the requested rendition.
