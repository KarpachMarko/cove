import { useCallback, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { ProviderTrack } from '@cove/core';
import { useServices } from '../../app/session';
import type { FlatListProps } from 'react-native';
import { artistNames, creditOptions } from './track-credits';

// FlatList mounts a buffer of off-screen rows. Only fetch details in the viewport.
export function useVisibleRows() {
  const [visible, setVisible] = useState<ReadonlySet<number>>(new Set());
  const onViewableItemsChanged = useCallback<
    NonNullable<FlatListProps<unknown>['onViewableItemsChanged']>
  >(({ viewableItems }) => {
    setVisible(
      new Set(
        viewableItems.flatMap(({ index }) => (index == null ? [] : [index])),
      ),
    );
  }, []);
  return { visible, onViewableItemsChanged };
}

export function useTrackArtists(track?: ProviderTrack, visible = true) {
  const { providers, providerKey } = useServices();
  const credits = useQuery(
    creditOptions(providers, providerKey, track, visible),
  );
  return track ? artistNames(track, credits.data) : undefined;
}
