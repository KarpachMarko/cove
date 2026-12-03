# Streaming cache

Expo Audio's playlist API does not expose a byte cache for streaming. Its separate download-first player option waits for an entire temporary download and would delay tap-to-play. A cache needs integration below the existing playlist abstraction.

1. Prototype Android Media3's `CacheDataSource` with a bounded least-recently-used eviction policy. Prototype progressive range caching on iOS with AVFoundation's resource loader. Verify initial playback, seeks, gapless transitions, lock-screen controls, and provider authorization with uncached sources before enabling a cache.
2. Limit the first implementation to Navidrome songs. Key cache entries by account, song, rendition, and source revision when available. Resolve authenticated stream URLs at request time. Never use an authenticated URL as a cache key or persist it in cache metadata. Isolate and purge account entries when disconnecting.
3. Expose a size cap and **Clear streaming cache** in Settings. Keep user-pinned downloads in durable storage with their own removal action.
4. Measure tap-to-first-request, tap-to-audible-playback, repeated play bandwidth, partial-range hits, and eviction on physical devices. Fully cached pinned audio should remain available through the offline library even after streaming cache eviction.

[Expo Audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/) · [Android Media3 cache](https://developer.android.com/media/media3/exoplayer/network-stacks) · [AVFoundation resource loading](https://developer.apple.com/documentation/avfoundation/avassetresourceloader)
