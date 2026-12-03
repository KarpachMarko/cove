export const playbackStorage: typeof import('./playback-storage.native').playbackStorage =
  {
    async load() {
      return undefined;
    },
    save() {},
    async clear() {},
  };
