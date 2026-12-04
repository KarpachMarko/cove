# Streaming cache

Cove now prefetches up to two upcoming Navidrome tracks while the current track plays. It skips durable downloads and installs only complete, validated cache files as upcoming playback sources. Failed transfers fall back to streaming. Files are limited to 24 MiB each and 96 MiB per queue. The cache keeps files for backward navigation until the queue is replaced and clears them on disconnect. It skips further prefetches when the queue budget is exhausted. This uses the existing playlist adapter and does not add native partial-range support.

Remaining work for a native byte cache:

1. Prototype Android Media3's `CacheDataSource` with a bounded least-recently-used eviction policy. Prototype progressive range caching on iOS with AVFoundation's resource loader. Verify initial playback, seeks, gapless transitions, lock-screen controls, and provider authorization with uncached sources before enabling a cache.
2. Limit the first implementation to Navidrome songs. Key cache entries by account, song, rendition, and source revision when available. Resolve authenticated stream URLs at request time. Never use an authenticated URL as a cache key or persist it in cache metadata. Isolate and purge account entries when disconnecting.
3. Expose a size cap and **Clear streaming cache** in Settings. Keep user-pinned downloads in durable storage with their own removal action.
4. Measure tap-to-first-request, tap-to-audible-playback, repeated play bandwidth, partial-range hits, and eviction on physical devices. Fully cached pinned audio should remain available through the offline library even after streaming cache eviction.

[Expo Audio](https://docs.expo.dev/versions/v58.0.0/sdk/audio/) · [Android Media3 cache](https://developer.android.com/media/media3/exoplayer/network-stacks) · [AVFoundation resource loading](https://developer.apple.com/documentation/avfoundation/avassetresourceloader)
