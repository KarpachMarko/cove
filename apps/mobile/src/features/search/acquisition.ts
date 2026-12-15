import { mutationOptions, type QueryClient } from '@tanstack/react-query';
import type { ZenSyncClient } from '@cove/core';
import { z } from 'zod';

const receipt = z.object({ id: z.string() });

// Serialize requests from the row, drawer and playlist picker. Keep both the
// retry key and successful receipt in the signed-in account's mutation cache.
export function acquisitionOptions(
  cache: QueryClient,
  providers: Pick<ZenSyncClient, 'requestTrack'> | null,
  providerKey: string,
  target: string,
) {
  const mutationKey = ['providers', providerKey, 'request', target];
  return mutationOptions({
    mutationKey,
    scope: { id: JSON.stringify(mutationKey) },
    gcTime: Infinity,
    networkMode: 'always',
    mutationFn: async (key: string) => {
      if (!providers || !target) throw new Error('Connect ZenSync first.');
      const history = cache
        .getMutationCache()
        .findAll({ mutationKey, exact: true });
      const previous = history.find((m) => m.state.status === 'success');
      if (previous) return receipt.parse(previous.state.data);
      const original = history[0]?.state.variables;
      return providers.requestTrack(
        target,
        typeof original === 'string' ? original : key,
      );
    },
  });
}
