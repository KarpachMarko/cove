export type StreamPrefetch = {
  uri(key: string): string | undefined;
  fetch(key: string, url: string, signal: AbortSignal): Promise<boolean>;
  forget(matches: (key: string) => boolean): void;
  clear(): void;
};
export function createStreamPrefetch(): StreamPrefetch {
  return {
    uri: () => undefined,
    fetch: async () => false,
    forget: () => {},
    clear: () => {},
  };
}
