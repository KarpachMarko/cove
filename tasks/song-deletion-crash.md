# Crash after submitting a song deletion request

Submitting **Delete song from library** sends the request to ZenSync successfully, then Cove crashes. The crash location and triggering screen state are unknown.

- Reproduce on Android with a test track and capture the crash stack and the timing of the success response, library refresh, and dismissal of the confirmation sheet.
- Verify Cove stays open, shows the submission confirmation, and safely refreshes views when the song disappears from the server. Cover deletion from a song list and from Now Playing, including the currently playing track.
- Verify the success path submits only one request per confirmation and that a failed request can still be retried.
