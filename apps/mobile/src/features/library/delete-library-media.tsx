import { useState } from 'react';
import { View } from 'react-native';
import * as Crypto from 'expo-crypto';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Song } from '@cove/core';
import { useServices } from '../../app/session';
import { Button } from '../../components/ui/button';
import { Text } from '../../components/ui/text';

export function DeleteLibraryMedia({
  songs,
  album,
  onBack,
  onDone,
}: {
  songs: readonly Song[];
  album: boolean;
  onBack: () => void;
  onDone: () => void;
}) {
  const { providers } = useServices();
  const cache = useQueryClient();
  const [requests] = useState(() =>
    [...new Map(songs.map((song) => [song.id, song])).values()].map((song) => ({
      song,
      key: Crypto.randomUUID(),
    })),
  );
  const [submitted, setSubmitted] = useState(0);
  const deletion = useMutation({
    mutationFn: async () => {
      if (!providers) throw new Error('Connect ZenSync in Settings first.');
      for (let index = submitted; index < requests.length; index++) {
        const { song, key } = requests[index]!;
        await providers.requestDeletion(song.id, key);
        setSubmitted(index + 1);
      }
    },
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['library'] });
    },
  });
  return (
    <View className="gap-3">
      <Text variant="heading" accessibilityRole="header">
        {album ? 'Delete album from library?' : 'Delete song from library?'}
      </Text>
      <Text>
        {album
          ? `Send deletion requests for ${requests.length} songs`
          : 'Send a deletion request'}{' '}
        to ZenSync’s shared Navidrome library. Approved requests remove the
        audio files from the server.
      </Text>
      {deletion.isSuccess ? (
        <>
          <Text accessibilityLiveRegion="polite">
            Submitted to ZenSync. Your server may require approval.
          </Text>
          <Button onPress={onDone}>Done</Button>
        </>
      ) : (
        <>
          {submitted > 0 && (
            <Text variant="caption">
              {submitted} of {requests.length} requests submitted
            </Text>
          )}
          {deletion.isError && (
            <Text accessibilityRole="alert" className="text-primary">
              {deletion.error.message}
            </Text>
          )}
          <View className="flex-row gap-2">
            <Button
              className="flex-1"
              variant="secondary"
              disabled={deletion.isPending}
              onPress={onBack}
            >
              {submitted ? 'Back' : 'Cancel'}
            </Button>
            <Button
              className="flex-1"
              loading={deletion.isPending}
              onPress={() => deletion.mutate()}
            >
              {deletion.isError ? 'Retry' : 'Request deletion'}
            </Button>
          </View>
        </>
      )}
    </View>
  );
}
