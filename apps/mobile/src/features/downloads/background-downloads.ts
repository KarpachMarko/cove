import { Platform } from 'react-native';
import * as Tasks from 'expo-task-manager';
import * as Background from 'expo-background-task';
import NetInfo from '@react-native-community/netinfo';
import { NavidromeClient } from '@cove/core';
import { credentials } from '../../platform/credentials';
import { offlineStore } from '../../platform/offline-store';
import { downloadAllowed, watchDownloadNetwork } from './download-network';
import { resolveGroups } from './download-groups';
import { downloadGroups } from './download-batch';

const task = 'cove.downloads';
export async function scheduleRecovery() {
  if (!(await Tasks.isTaskRegisteredAsync(task)))
    await Background.registerTaskAsync(task, { minimumInterval: 30 });
}
Tasks.defineTask(task, async () => {
  const controller = new AbortController();
  const expiry =
    Platform.OS === 'ios'
      ? Background.addExpirationListener(() => controller.abort('expired'))
      : undefined;
  try {
    const session = await credentials.load();
    if (!session?.accountId) return Background.BackgroundTaskResult.Success;
    const account = session.accountId;
    const preferences = await offlineStore.preferences(account);
    if (!downloadAllowed(await NetInfo.fetch(), preferences.network))
      return Background.BackgroundTaskResult.Success;
    const library = new NavidromeClient(session.navidrome);
    // Rebuild authenticated requests only from the current secure session.
    for (const { song, resumeQuality } of offlineStore.transfers(account)) {
      if (!resumeQuality || controller.signal.aborted) continue;
      await offlineStore.download(
        account,
        song,
        resumeQuality,
        library.stream(song.id, resumeQuality),
        {
          artwork: library.artwork(song.coverArt, 480),
          watchNetwork: (block) => watchDownloadNetwork(account, block),
          signal: controller.signal,
          recoverable: true,
        },
      );
    }
    if (
      !controller.signal.aborted &&
      (preferences.all || preferences.sources.length)
    ) {
      const { groups } = await resolveGroups(
        account,
        library,
        preferences,
        controller.signal,
      );
      await downloadGroups(
        account,
        library,
        groups,
        await offlineStore.quality(),
        true,
        controller.signal,
      );
    }
    return Background.BackgroundTaskResult.Success;
  } catch {
    return Background.BackgroundTaskResult.Failed;
  } finally {
    expiry?.remove();
  }
});
