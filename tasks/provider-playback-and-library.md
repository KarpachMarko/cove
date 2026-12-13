# Provider playback and library actions

## Track rows and album playback

- Make tapping the body of a playable provider track row start playback. Keep album links, request buttons, and the action menu independently tappable. Play the library copy when a match is available, and preserve the request action for tracks that cannot be streamed.
- Add **Play Next** and **Add to Queue** swipe actions to provider track rows using the same gestures and accessibility actions as library tracks. Verify both queue positions for provider-only tracks and tracks matched to the library.
- When playback starts from a provider album, queue the full playable album in disc and track order and start at the selected track if the user tapped a row. Check that the next track advances within the album and that single-track playback from search still works.

## Artist releases

- Sort Albums, Singles, and EPs by release date within their existing artist sections. Use newest first and place releases with unknown dates last. Verify with out-of-order results, partial dates, and tied dates.

## Add to playlist

- Offer **Add to playlist** for provider tracks. If the track is already in Navidrome, add the existing library song. Otherwise, request acquisition through ZenSync, wait for the recording to be indexed in Navidrome, and add that library song to the selected playlist automatically.
- Show progress through acquisition and indexing, and report a failure if either step fails. Verify retries avoid duplicate acquisitions and duplicate playlist entries caused by retrying the same action.
