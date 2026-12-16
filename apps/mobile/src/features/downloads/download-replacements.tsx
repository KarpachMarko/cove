import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServices, useSession } from '../../app/session';
import { offlineStore } from '../../platform/offline-store';
import type { Download, DownloadReplacement } from './download-model';
import { watchDownloadNetwork } from './download-network';
import { indexedReplacement } from './replacement-song';

export const downloadReplacementsKey = (account: string) =>
  ['download-replacements', account] as const;

function RefreshDownload({
  account,
  replacement,
}: {
  account: string;
  replacement: DownloadReplacement;
}) {
  const { library, providers } = useServices();
  const cache = useQueryClient();
  const { mutateAsync: refresh } = useMutation({
    mutationKey: ['download', account],
    networkMode: 'always',
    mutationFn: async ({
      copy,
      signal,
      replacementTitle,
    }: {
      copy: Download;
      signal: AbortSignal;
      replacementTitle?: string;
    }) => {
      const source = replacement.song.id;
      const updated = await indexedReplacement(
        library,
        replacement.song,
        signal,
        replacementTitle,
      );
      if (!updated)
        throw new Error('Waiting for Navidrome to index the replacement.');
      await offlineStore.download(
        account,
        updated,
        copy.quality,
        library.stream(updated.id, copy.quality),
        {
          signal,
          artwork: library.artwork(updated.coverArt, 480),
          replaces: { id: source, file: copy.file },
          watchNetwork: (block) => watchDownloadNetwork(account, block),
        },
      );
      const remaining = offlineStore.localCopy(account, source)?.copy;
      if (remaining && (updated.id !== source || remaining.file === copy.file))
        throw new Error('Could not update the downloaded song.');
    },
    onSettled: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['downloads', account] }),
        cache.invalidateQueries({ queryKey: ['transfers', account] }),
      ]);
    },
  });
  useQuery({
    queryKey: [
      'refresh-download',
      account,
      replacement.providerKey,
      replacement.id,
    ],
    enabled: Boolean(providers),
    queryFn: async ({ signal }) => {
      const { state, review, replacementTitle } =
        await providers!.songReplacement(replacement.id, signal);
      if (state === 'queued' || state === 'running') return 'waiting';
      if (review) return 'review';
      if (state === 'completed') {
        const source = replacement.song.id;
        const copy = offlineStore.localCopy(account, source)?.copy;
        if (copy) {
          if (await library.isScanning(signal)) return 'waiting';
          await refresh({ copy, signal, replacementTitle });
        } else {
          const transfer = offlineStore.transfer(account, source);
          if (transfer && transfer.state !== 'failed') return 'waiting';
        }
        void cache.invalidateQueries({ queryKey: ['library'] });
      }
      if (signal.aborted) return 'waiting';
      await offlineStore.removeReplacement(account, replacement.id);
      void cache.invalidateQueries({
        queryKey: downloadReplacementsKey(account),
      });
      return 'done';
    },
    retry: false,
    refetchInterval: ({ state }) =>
      state.data === 'done' || state.data === 'review'
        ? false
        : state.error
          ? 60_000
          : 5_000,
  });
  return null;
}

export function DownloadReplacements() {
  const { session } = useSession();
  const { providerKey } = useServices();
  const account = session?.accountId ?? '';
  const pending = useQuery({
    queryKey: downloadReplacementsKey(account),
    queryFn: () => offlineStore.replacements(account),
    networkMode: 'always',
  });
  return pending.data
    ?.filter((item) => item.providerKey === providerKey)
    .map((item) => (
      <RefreshDownload key={item.id} account={account} replacement={item} />
    ));
}
