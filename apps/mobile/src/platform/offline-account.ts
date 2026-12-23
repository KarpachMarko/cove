import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { serverUrl, type Session } from '@cove/core';
import { z } from 'zod';

// A new login changes both tokens and the salt. Keep only the local UUID
// under an opaque key scoped to the server (including its path) and user.
async function accountKey({ url, username }: Session['navidrome']) {
  const digest = await Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    JSON.stringify([serverUrl(url), username.trim()]),
  );
  return `cove.offline.v1.${digest}`;
}

export async function rememberOfflineAccount(session: Session) {
  if (!session.accountId) return;
  await SecureStore.setItemAsync(
    await accountKey(session.navidrome),
    session.accountId,
    {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    },
  );
}

export async function offlineAccountId(connection: Session['navidrome']) {
  const saved = await SecureStore.getItemAsync(await accountKey(connection));
  return saved ? z.string().uuid().parse(saved) : Crypto.randomUUID();
}
