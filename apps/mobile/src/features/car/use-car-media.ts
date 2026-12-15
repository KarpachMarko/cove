import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NavidromeClient, QueueEntry } from '@cove/core';
import { carMedia } from '../../platform/car-media';
import type { PlaybackActions } from '../playback/playback-provider';
import { createCarCatalog } from './car-catalog';

export function useCarMedia(
  library: NavidromeClient,
  entries: readonly QueueEntry[],
  actions: PlaybackActions,
  providerKey: string,
  currentArtists: string | undefined,
) {
  const cache = useQueryClient();
  const catalog = useMemo(
    () => createCarCatalog(cache, library, providerKey),
    [cache, library, providerKey],
  );
  const current = useRef({ entries, actions });

  useLayoutEffect(() => {
    current.current = { entries, actions };
  }, [entries, actions]);

  useEffect(() => {
    const media = carMedia;
    if (!media) return;
    let active = true;
    const browse = media.addListener('carBrowse', ({ requestId, parentId }) => {
      void catalog.children(parentId, current.current.entries).then(
        (items) => {
          if (active) media.resolveCarBrowse(requestId, items);
        },
        () => {
          if (active) media.resolveCarBrowse(requestId, null);
        },
      );
    });
    const play = media.addListener('carPlay', ({ mediaId }) => {
      const selection = catalog.selection(mediaId);
      if (!selection) return;
      if (selection.queueKey !== undefined)
        current.current.actions.playEntry(selection.queueKey);
      else current.current.actions.play(selection.seed, selection.index);
    });
    media.setCarMediaReady(true);
    return () => {
      active = false;
      media.setCarMediaReady(false);
      browse.remove();
      play.remove();
    };
  }, [catalog]);

  useEffect(() => {
    carMedia?.notifyCarQueueChanged(entries.length);
  }, [entries, currentArtists]);
}
