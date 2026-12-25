import { createHash, randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { offlineAccountId, rememberOfflineAccount } from './offline-account';

const values = vi.hoisted(() => new Map<string, string>());
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1,
  getItemAsync: async (key: string) => values.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    values.set(key, value);
  },
}));
vi.mock('expo-crypto', () => ({
  randomUUID,
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, input: string) =>
    createHash(algorithm).update(input).digest('hex'),
}));

it('reuses the existing offline UUID across logins only for the same server path and username', async () => {
  const navidrome = {
    url: 'https://music.example.com/one',
    username: 'listener',
    token: 'old-token',
    salt: 'old-salt',
  };
  const accountId = randomUUID();
  await rememberOfflineAccount({ navidrome, accountId });
  expect([...values.values()]).toEqual([accountId]);
  const fresh = {
    ...navidrome,
    url: navidrome.url + '/',
    token: 'new-token',
    salt: 'new-salt',
    playlistToken: 'web',
  };
  expect(await offlineAccountId(fresh)).toBe(accountId);
  for (const other of [
    { ...fresh, username: 'other' },
    { ...fresh, url: 'https://music.example.com/two' },
    { ...fresh, url: 'https://different.example.com/one' },
  ]) {
    const otherId = await offlineAccountId(other);
    expect(otherId).not.toBe(accountId);
    await rememberOfflineAccount({ navidrome: other, accountId: otherId });
    expect(await offlineAccountId(other)).toBe(otherId);
    expect(await offlineAccountId(fresh)).toBe(accountId);
  }
});
