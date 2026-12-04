export type StreamPrefetch = {
  uri(key: string): string | undefined;
  fetch(key: string, url: string, signal: AbortSignal): Promise<boolean>;
  clear(): void;
};
export function createStreamPrefetch(): StreamPrefetch {
  return { uri: () => undefined, fetch: async () => false, clear: () => {} };
}
