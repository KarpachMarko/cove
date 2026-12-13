# Playback device validation

## Reported timeline mismatch

- Investigate the Android playback timeline mismatch. The report shows a 3:30 track at 0:32 in Cove and a 3:30 track at 3:27 on the Android media card under the Yandex Station Max output. The screenshots do not establish which position matched the audio or what triggered the mismatch.
- Reproduce with the reported output, then compare Cove, Android's media card, and audible playback through seeking, track changes, background/resume, queue restoration, and output changes. Verify both displays follow the current track and position and both seek controls affect the same playback session.

## Pending device checks

- Measure tap to audible playback for a cold and warm All Songs session and a playlist with thousands of entries. Cover Play, Shuffle, and tapping a song near the end. Compare startup with the prior version using the same server and media. Avoid logging authenticated URLs.
- Check completion and queue order for slow All Songs pagination, duplicate playlist entries, Play Next and Play Last during a fill, reordering across the native buffer boundary, and replacing a queue while an older load is pending. Exercise very short tracks and putting the app in the background immediately after play. JavaScript progressively loads the queue and can be suspended in the background. The native previous button only sees the eight entries kept before the initial selection. Cove's own Previous button can move further back. If device testing shows interruptions under these conditions, move refill and history management into the native transport.
- On the current Media3 build, retest the earlier Android 12 crash in `MediaUtils.mergePlayerInfo`. Restore a large All Songs queue paused near the end of a track, toggle shuffle, cycle repeat to One, and press Play. The earlier failure referenced track index 9 with a seven-item controller timeline.
- Verify Repeat One restarts the same track and Repeat All wraps a complete queue, including after jumping to a late entry. Check background wrapping with short tracks and while pagination is still running. Toggle shuffle while playing and while paging in All Songs, add a track with Play Last, and confirm the remaining original order and the saved modes, track, and position survive a restart.
- On Android 12 and iOS, test partial and cancelled mini-player swipes, fast flings, reduced motion, screen reader controls, slider and scroll gestures, Queue back navigation, and the song action drawer.
- Deploy the ZenSync worktree and use a key with `search:read` and `stream:read` to test full playback and seeking with configured Deezer and Lossless.am accounts. Keep `requests:create` for acquisitions. Deezer currently buffers full audio server-side, so include first-play latency in these checks. Cove can open artist pages for Deezer. Lossless.am artist search and discography depend on a verified upstream API contract.
