import { useMutation, useMutationState } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import type { ProviderTrack } from '@cove/core';
import { Check, Plus } from 'lucide-react-native';
import { useServices } from '../../app/session';
import { IconButton } from '../../components/ui/button';

export function useProviderRequest(track: ProviderTrack) {
  const { providers, providerKey } = useServices();
  const mutationKey = ['providers', providerKey, 'request', track.target];
  // Retain request identity/status across virtualized row unmounts and search changes.
  // The authenticated QueryClient owns this state and is discarded on disconnect.
  const previous = useMutationState({
    filters: { mutationKey, exact: true },
    select: (mutation) => ({
      key:
        typeof mutation.state.variables === 'string'
          ? mutation.state.variables
          : undefined,
      status: mutation.state.status,
      error: mutation.state.error,
    }),
  }).at(-1);
  const request = useMutation({
    mutationKey,
    gcTime: Infinity,
    mutationFn: (key: string) => {
      if (!providers) throw new Error('Connect ZenSync first.');
      return providers.requestTrack(track.target, key);
    },
  });
  const submitted = previous?.status === 'success';
  return {
    submitted,
    pending: previous?.status === 'pending',
    error: previous?.error,
    submit: () => request.mutate(previous?.key ?? Crypto.randomUUID()),
  };
}

export function ProviderRequestButton({
  request,
}: {
  request: ReturnType<typeof useProviderRequest>;
}) {
  return (
    <IconButton
      icon={request.submitted ? Check : Plus}
      label={request.submitted ? 'Request submitted' : 'Add to library'}
      disabled={request.submitted || request.pending}
      loading={request.pending}
      onPress={request.submit}
    />
  );
}
