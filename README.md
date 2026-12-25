# Cove

A React Native music client for iPhone and Android 12 or later: browse and stream your **Navidrome** collection, manage a listening queue, reorder playlists, and search **ZenSync** providers. The starting UI follows the Familiar design with Cove's pink palette.

## Development

Use Node **26** and **pnpm 12.18.0**. From the repository root:

```sh
pnpm install
pnpm android       # Build/install the Android development app (Android SDK + JDK required)
pnpm ios           # Build/install the iOS development app (macOS + Xcode required)
pnpm start         # Metro for an already installed development build
```

The first two commands generate the native project locally. Run on a connected device or an available emulator/simulator. iOS cannot be compiled locally on Linux; use a Mac or configure an Expo cloud development build. Background audio and system media controls must be tested in a development build rather than Expo Go.

For the installed Linux toolchain, USB pairing, and physical-device commands, see [Android device development](docs/android-development.md).

In the app, enter your HTTPS Navidrome address, username, and password. Reverse-proxy subpaths are supported. Cove obtains both the OpenSubsonic and web API credentials at sign-in, saves them in device secure storage, and discards the password. Optionally enter a ZenSync HTTPS address and API key with `search:read` for discovery, `stream:read` for provider playback, `requests:create` for library requests, and `requests:read` for acquisition status. Provider playback and Deezer artist results require the accompanying ZenSync changes. No secrets belong in source files or `EXPO_PUBLIC_*` variables.

Cove uses the Navidrome web API to preserve hidden playlist entries when files are missing. If you signed in before this update or your web session has expired, sign in again before editing those playlists.

**Replace song** uses ZenSync’s audio replacement job. Open a library song’s action drawer, play a candidate from your library or a provider, then tap **Replace**. The latest candidate you played is selected. This requires an updated ZenSync server connected to the same Navidrome library and a ZenSync administrator API key with `song-replacement:write`.

## Offline listening

Use a library song’s three-dot menu → **Download** or open a playlist and tap the download icon in the top bar. Offline, Library and Search show saved tracks, albums, artists, and playlists you’ve opened or synced. Partially downloaded albums and playlists play only their saved tracks. **Library → Downloaded** shows transfers and storage use. **Settings → Download quality** controls future copies; **Replace download** updates an existing copy. MP3 options require transcoding on the Navidrome server. Cove retries interrupted manual downloads from the beginning when your device grants background time and credentials are available. You can also retry from Downloaded.

**Settings → Sign out** stops playback and active transfers and clears saved credentials. Your downloads, artwork, offline playlists and automatic download settings stay on the device. Sign in with the same Navidrome server address and username to use them again. To remove them, choose **Settings → Delete offline data** and confirm while signed in to that account. This leaves your server library and other accounts alone.

Downloads require a rebuilt native app with Expo SQLite. Removed/replaced files are reclaimed on the next launch so tracks already loaded in a queue can finish playing. Provider tracks must first be added to Navidrome. Offline artwork and native background transfers are still pending.

On a playlist, the download icon disappears once all songs are saved. Drag a song to reorder it, then use the checkmark in the top right to save or the gray X to discard the changes.

In a song’s action drawer, tap the title to open its album or the artist name to open the artist. Use **Search providers** in the three-dot menu on songs, albums, and artists to search with their details filled in.

Tap anywhere on a provider song’s artwork or text to play it. Press and hold a provider album in search, on the artist page, or on its header to play, shuffle, or queue the album.

Open an album’s three-dot menu or press and hold an album in the library to download it or add its tracks to the queue or a playlist. Use **Settings → Automatic downloads** to choose an allowed network and download the whole library or selected albums, artists, and playlists. Tap a source’s limit to cap future automatic audio downloads. Shared songs count once per source. Reducing the limit keeps existing copies. The default allows unmetered Wi-Fi or Ethernet. Removing a selection keeps copies already on the device.

## Structure

- `apps/mobile`: native navigation, feature screens, shared UI controls, and platform adapters.
- `packages/core`: platform-independent music models, validated API clients, queue operations, and search matching.
- `docs/architecture/mobile.md`: ownership rules, service contracts, and the path to future desktop shells.

The stack is Expo, TypeScript, NativeWind/Tailwind, React Navigation, TanStack Query, TanStack Form, and Zod. Native UI primitives follow shadcn's component ownership approach without using browser-only controls. See [architecture and integration details](docs/architecture/mobile.md) and [project conventions](AGENTS.md).

## Checks

```sh
pnpm check
pnpm --filter @cove/mobile exec expo install --check
pnpm --filter @cove/mobile export  # iOS and Android Hermes bundles; not native app compilation
```

The app and service flows are implemented, but real-server and physical-device validation is still required. Adding a provider track to a playlist checks Navidrome first, then requests missing music and waits for indexing. Retries reuse the request within the signed-in session. Pending actions do not survive an app restart. See [validation and remaining decisions](docs/validation.md) before treating this as release-ready.

## Planning and designs

- [Project scope and implementation status](PLAN.md)
- [Design inventory and provenance](docs/design/README.md)
- [Interactive mobile mockups](docs/design/mobile-concepts/index.html)
- [Original app-icon concepts](docs/design/app-icons/index.html)
- [Ten pink Cove icon concepts](docs/design/app-icons/cove-pink/index.html)

The archived HTML files open directly without a server. They retain all design directions and simulated interactions; no final icon has been selected.
