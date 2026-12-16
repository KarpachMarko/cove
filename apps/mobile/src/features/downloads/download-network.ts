import NetInfo from '@react-native-community/netinfo';
import type { NetInfoState } from '@react-native-community/netinfo';
import { offlineStore } from '../../platform/offline-store';
import type { DownloadPreferences } from './download-preferences';

export function downloadAllowed(
  state: NetInfoState,
  policy: DownloadPreferences['network'],
) {
  if (!state.isConnected || state.isInternetReachable === false) return false;
  return (
    policy === 'any' ||
    ((state.type === 'wifi' || state.type === 'ethernet') &&
      !state.details.isConnectionExpensive)
  );
}

const policyListeners = new Set<(account: string) => void>();

export function downloadNetworkChanged(account: string) {
  for (const listener of policyListeners) listener(account);
}

export async function watchDownloadNetwork(account: string, block: () => void) {
  let stopped = false;
  let revision = 0;
  let latest: NetInfoState | undefined;
  const check = (state: NetInfoState) => {
    latest = state;
    const sequence = ++revision;
    void offlineStore.preferences(account).then(
      ({ network }) => {
        if (
          !stopped &&
          revision === sequence &&
          !downloadAllowed(state, network)
        )
          block();
      },
      () => {
        if (!stopped) block();
      },
    );
  };
  const subscriber = (changed: string) => {
    if (changed === account && latest) check(latest);
  };
  const unsubscribe = NetInfo.addEventListener(check);
  policyListeners.add(subscriber);
  const stop = () => {
    stopped = true;
    policyListeners.delete(subscriber);
    unsubscribe();
  };
  try {
    const [state, { network }] = await Promise.all([
      NetInfo.fetch(),
      offlineStore.preferences(account),
    ]);
    if (!latest) latest = state;
    if (!downloadAllowed(latest, network)) block();
    return stop;
  } catch (error) {
    stop();
    throw error;
  }
}
