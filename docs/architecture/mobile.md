# Mobile architecture

## Decisions

Cove starts with **React Native, Expo SDK 58, and TypeScript**, targeting **iOS and Android 12 (API 31) or later**. Expo generates the native projects from `app.config.ts`; generated `ios/` and `android/` folders are ignored. Development builds include the audio background service and secure-storage modules. Expo Go is not the playback acceptance environment.

**NativeWind 4 / Tailwind 3** provides `className` styling on native views. Shared native components in `components/ui` own buttons, text, text inputs, notices, and artwork. They follow shadcn's small, source-owned component approach. Browser shadcn/Radix components are not compatible with native views and are not installed. More complex native controls can adopt React Native Reusables primitives when needed. Babel and Metro use their supported CommonJS configuration entry points; application, Tailwind, Expo, lint, and test configuration use TypeScript.

**React Navigation** supplies native stacks, Library/Search bottom tabs, and the modal player. Playlists are reached from Library; the home screen has no additional app-name header. **React Native Keyboard Controller** supplies a shared focused-field-aware form scroll view for setup and connection editing on both platforms. The app does not currently expose URL query state; nuqs belongs in a future URL-based shell, rather than being forced into native component state.

**TanStack Query** owns service reads, pagination, connection/acquisition mutations, request identity, and caching. **TanStack Form with Zod** owns connection, search, and playlist-editor drafts. Shared native input fields display typed validation errors. Playback transport and queue position are native audio state, not a server-query cache.

## Ownership and dependency direction

```text
apps/mobile/src/
  app/                    Composition, providers, navigation, account caches
  components/ui/          Domain-independent native controls and typography
  features/
    connection/           Connect, validate, change accounts
    library/              Paged collections, details, library playback preparation
    playback/             Shared player state, track actions, mini/full player, queue
    playlists/            Separate editable order, explicit save, navigation guard
    search/               Source-specific results and acquisition requests
  platform/               Native audio and OS credential storage adapters
  theme/                  Native API color tokens
packages/core/src/
  models.ts               Shared domain types and runtime response validation
  services/               OpenSubsonic and ZenSync clients, safe HTTP transport
  playback/               Pure occurrence-aware queue and shuffle operations
  search/                 Conservative library recording matching
```

The mobile app imports `@cove/core`; core never imports React, React Native, Expo, or the mobile app. ESLint enforces that boundary and prevents UI primitives from depending on features. Feature screens compose shared controls; service details stay out of screen rendering code. Avoid introducing cross-feature global stores for server data.

A future Windows/macOS React Native app, Linux shell, or web app can consume the core package. It must supply an actual audio backend, OS credential store, navigation, and appropriate UI. Expo does not imply automatic desktop support. The default platform adapters fail closed; mobile selects the `.native.ts` implementations. Desktop-specific components can be added without moving native dependencies into core. A second UI package should be extracted when a second shell exists and establishes what is actually shared.

## Connections and account boundaries

- Server addresses must be HTTPS and may include a reverse-proxy subpath. URL credentials, queries, and fragments are rejected.
- Cove sends the username and password to Navidrome’s HTTPS `/auth/login` endpoint. The response provides the web session token, OpenSubsonic token and salt. Cove verifies OpenSubsonic access with `ping` before storing the credentials and discards the password.
- Session credentials use Expo SecureStore (iOS Keychain / Android Keystore-backed encrypted storage), never plain preferences or an environment variable bundled into the app.
- ZenSync is optional and uses its bearer API key. Discovery uses `search:read`, playback uses `stream:read`, and acquisition uses `requests:create` and `requests:read`.
- ZenSync can be edited in Connections without replacing Navidrome credentials. Leaving its replacement-key field empty keeps the saved key. Each saved provider connection gets a non-secret ID used in provider query and acquisition keys, so old results/receipts cannot appear under a changed URL or credential.
- Connection setup validates Navidrome with `ping`. ZenSync access is checked by each provider query and reports its own error; a failed provider does not prevent library playback.
- Every authenticated mount gets its own QueryClient. Signing out clears the stored session, disposes audio, cancels reads, and discards the account cache. Late mutations can only update their discarded cache.
- Before sign-out, SecureStore keeps the local offline UUID under a key derived from the normalized server URL and username. Signing in again reopens that UUID even after tokens change. Confirming Delete offline data clears that account’s files, SQLite records and automatic download rules, then starts a fresh local UUID and query cache with the current credentials.
- Requests time out after 20 seconds and forward cancellation. HTTP, schema, and transport failures are sanitized rather than exposing credential-bearing URLs or raw response bodies. Authentication failures do not automatically retry.

## Service contracts

Cove uses OpenSubsonic for library reads and playlist writes. Recovering hidden playlist entries also requires Navidrome web API access.

| Operation              | Endpoint                                                        |
| ---------------------- | --------------------------------------------------------------- |
| Validate connection    | `ping`                                                          |
| Browse songs / search  | `search3`, with song offsets                                    |
| Recently added albums  | `getAlbumList2`, newest, with offsets                           |
| Album / artist detail  | `getAlbum`, `getArtist`                                         |
| Artists                | `getArtists` alphabetical index                                 |
| Playlists / detail     | `getPlaylists`, `getPlaylist`                                   |
| Persist playlist order | `createPlaylist` with `playlistId` and repeated `songId` fields |
| Artwork / playback     | `getCoverArt`, `stream`                                         |

Navidrome can exclude missing files from both the entries and count returned by `getPlaylist`. Before replacing an existing playlist with `createPlaylist`, Cove checks the stored count from `getPlaylists`. If entries are hidden, Cove reads the full order from `/api/playlist/{id}/tracks` and verifies the count and visible sequence. Hidden occurrences retain their slots during reordering. Deletions remove only the selected visible occurrences. Adding at the top prepends to the complete list. Adding at the bottom uses `updatePlaylist` to append directly.

The native playlist read uses the web session token from sign-in. If authorization expires or the full order cannot be verified, Cove stops before replacing the playlist.

Cove only enables editing on playlists owned by the current user and not marked readonly. Saves are explicit, block further order edits while in flight, retain drafts on failure, and protect unsaved changes on navigation. The API does not provide an order revision precondition: simultaneous edits from another client remain last-write-wins, and need a service contract if conflict detection becomes required.

Song and album browsing is paginated. Album and playlist play use their complete detail response. All Songs starts from loaded browse pages and fetches subsequent pages during playback. A cold library shuffle starts with a small `getRandomSongs` batch and shuffles the remainder as it loads. The authenticated query cache can reuse a recent complete library snapshot. The artist index and playlist list are unpaginated.

ZenSync contracts were inspected in `~/SoftwareDev/zensync`, particularly `internal/app/api_keys.go`, `providers.go`, `requests.go`, and `web/src/lib/api.ts`:

- `GET /api/v2/search?q=…&provider=deezer|lossless&details=1`, bearer authentication.
- `POST /api/v2/requests`, JSON `{ target }`, bearer authentication and a stable `Idempotency-Key` reused on retry.
- Target identities stay `deezer:track:<id>` or `lossless:track:<source>:<id>`; source IDs must never be merged across providers.
- Provider search includes album results and requests Deezer artists with `artists=1`. The app uses source-qualified targets for album details and Deezer artist details.
- The request button and playlist picker share a receipt and retry key per provider connection and recording until sign-out or app restart.
- For playlist additions, Cove checks Navidrome before requesting acquisition. It polls `GET /api/v2/requests` for the receipt ID and waits for the indexed song. When the receipt is absent or the key lacks `requests:read`, Cove checks Navidrome directly. Polling retries up to 60 times at five-second intervals. Only the final playlist read and write use the shared playlist write scope. Provider additions skip songs already in the playlist, including after a lost write response.
- Full-track provider playback uses `GET /api/v2/providers/{provider}/stream` with `stream:read` on a compatible ZenSync server. Cove sends the bearer key in native audio request headers and uses a separate listening session ID for range requests. Library acquisition continues to use its own request flow.

Library, Deezer, and lossless.am queries fail and retry independently. Search scopes are native state. Known matches in loaded library search pages are deduplicated in All; Providers scope can play a known match from the library. Matching uses a shared ISRC when available. Otherwise it requires normalized title, artist, album, and a two-second duration tolerance. This is conservative metadata matching, not an authoritative recording identity map. Unloaded library pages can contain additional duplicates. Exact cross-service deduplication/readiness needs a supported identity contract before it can be guaranteed.

## Audio and queue

Expo Audio's native playlist is the playback authority, including automatic track progression. The application does not depend on a JavaScript end-of-track callback running while suspended. The adapter enables background playback, silent-mode playback, interruption handling, and system lock-screen controls. Microphone permissions and background recording are disabled.

Queue entries have unique occurrence keys independent of song IDs. Play next inserts immediately after the active occurrence; Play last appends. Only upcoming occurrences can move, so queue reordering never replaces the currently playing audio. Full player, mini-player, and queue share a provider with separate subscriptions for playback progress, queue data, and controls. The playlist editor owns its own draft. Queue and playlist lists use drag handles with accessibility actions. The queue displays every occurrence in order and highlights the current track in place. Tapping a row starts that occurrence. Dragging an earlier track below the current track adds a copy to play next. Library and playable provider rows share swipe and accessibility queue commands. Provider album playback keeps playable occurrences in disc and track order, preserving catalog order for ties or missing positions. Search plays a single recording.

Cove starts the native playlist with a short range around the selected track and adds upcoming tracks in batches. The Android Expo Audio patch submits the initial sources as one Media3 timeline update. The native player advances through tracks it already has while JS fills the queue and updates lock-screen metadata. Navidrome tracks report playback transitions through the supported server endpoint. Inside the app, Previous can load earlier tracks outside the native history. Native seek uses seconds and enables when a duration is loaded. See [playback device validation](../../tasks/playback-device-validation.md) for performance and background checks.

Cove saves the queue, selected occurrence, and playback position on the device. It updates the saved position periodically and when the app leaves the foreground. Relaunch restores the queue paused. Signing out clears the saved queue for that connection.

## References

- [Expo Audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/)
- [Expo SecureStore](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)
- [NativeWind installation](https://www.nativewind.dev/docs/getting-started/installation)
- [OpenSubsonic API](https://opensubsonic.github.io/)
