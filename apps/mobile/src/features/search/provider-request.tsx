import { acquisitionOptions } from './acquisition';
import {
  useMutation,
  useMutationState,
  useQueryClient,
} from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import type { ProviderTrack } from '@cove/core';
import { Check, Plus } from 'lucide-react-native';
import { useServices } from '../../app/session';
import { IconButton } from '../../components/ui/button';

export function useProviderRequest(track: ProviderTrack) {
  const { providers, providerKey } = useServices();
  const options = acquisitionOptions(
    useQueryClient(),
    providers,
    providerKey,
    track.target,
  );
  const previous = useMutationState({
    filters: { mutationKey: options.mutationKey, exact: true },
    select: ({ state }) => ({ status: state.status, error: state.error }),
  }).at(-1);
  const request = useMutation(options);
  const submitted = previous?.status === 'success';
  return {
    submitted,
    pending: previous?.status === 'pending',
    error: previous?.error,
    submit: () => request.mutate(Crypto.randomUUID()),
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
