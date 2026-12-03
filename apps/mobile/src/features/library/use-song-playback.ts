import { useQueryClient } from '@tanstack/react-query';
import { PAGE_SIZE, shuffled } from '@cove/core';
import type { Song } from '@cove/core';
import { useServices } from '../../app/session';
import {
  usePlaybackActions,
  usePlaybackBusy,
} from '../playback/playback-provider';

const SNAPSHOT = ['library', 'playable-songs'] as const;
const FRESH_FOR = 60_000;

export function useSongPlayback(pages: readonly Song[][]) {
  const { library } = useServices();
  const { play } = usePlaybackActions();
  const busy = usePlaybackBusy();
  const cache = useQueryClient();
  return {
    isPending: busy,
    invalidate() {
      void cache.invalidateQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] === 'library' &&
          (queryKey[1] === 'playable-songs' || queryKey[1] === 'playable-page'),
        refetchType: 'none',
      });
    },
    play(selected?: Song) {
      const firstPages = pages.flat();
      const snapshot = cache.getQueryState<Song[]>(SNAPSHOT);
      const full =
        snapshot?.data &&
        !snapshot.isInvalidated &&
        Date.now() - snapshot.dataUpdatedAt < FRESH_FOR
          ? snapshot.data
          : undefined;
      if (full?.length) {
        const index = full.findIndex((song) => song.id === selected?.id);
        if (!selected || index >= 0) {
          play(full, index, !selected);
          return;
        }
      }

      let seed: readonly Song[] = firstPages;
      play(
        selected
          ? firstPages
          : async (signal) => {
              try {
                seed = await library.randomSongs(20, signal);
              } catch (issue) {
                if (signal.aborted || !firstPages.length) throw issue;
                seed = [];
              }
              if (!seed.length) seed = shuffled(firstPages).slice(0, 20);
              return seed;
            },
        selected ? firstPages.findIndex((song) => song.id === selected.id) : 0,
        false,
        async (signal, append) => {
          const seen = new Set(seed.map((song) => song.id));
          const all = [...firstPages];
          const shuffledRemainder: Song[] = [];
          function take(page: readonly Song[]) {
            const added = page.filter(({ id }) => {
              if (seen.has(id)) return false;
              seen.add(id);
              return true;
            });
            if (selected) append(added);
            else shuffledRemainder.push(...added);
          }
          if (!selected) take(firstPages);

          if (pages.at(-1)?.length === PAGE_SIZE) {
            for (let offset = firstPages.length; !signal.aborted;) {
              const queryKey = ['library', 'playable-page', offset];
              const cancelPage = () => {
                void cache.cancelQueries({ queryKey, exact: true });
              };
              signal.addEventListener('abort', cancelPage, { once: true });
              const page = await cache
                .fetchQuery({
                  queryKey,
                  staleTime: FRESH_FOR,
                  queryFn: ({ signal }) =>
                    library.playbackSongs(offset, signal),
                })
                .finally(() => signal.removeEventListener('abort', cancelPage));
              if (signal.aborted) return;
              if (!page.length) break;
              all.push(...page);
              take(page);
              offset += page.length;
            }
          }
          if (signal.aborted) return;
          cache.setQueryData(SNAPSHOT, [
            ...new Map(all.map((song) => [song.id, song])).values(),
          ]);
          if (!selected) append(shuffled(shuffledRemainder));
        },
      );
    },
  };
}
