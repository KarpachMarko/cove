import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  execute: undefined as undefined | (() => Promise<number>),
  load: vi.fn(),
  fetch: vi.fn(),
  download: vi.fn(),
  transfers: vi.fn(),
}));
vi.mock('expo-task-manager', () => ({
  defineTask: (_name: string, run: () => Promise<number>) => {
    state.execute = run;
  },
}));
vi.mock('expo-background-task', () => ({
  BackgroundTaskResult: { Success: 1, Failed: 2 },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@react-native-community/netinfo', () => ({
  default: { fetch: state.fetch },
}));
vi.mock('../../platform/credentials', () => ({
  credentials: { load: state.load },
}));
vi.mock('../../platform/offline-store', () => ({
  offlineStore: {
    preferences: async () => ({ network: 'wifi', sources: [], all: false }),
    transfers: state.transfers,
    download: state.download,
  },
}));
import './background-downloads';

beforeEach(() => {
  vi.clearAllMocks();
  state.load.mockResolvedValue({
    accountId: 'active',
    navidrome: {
      url: 'https://library.test',
      username: 'user',
      token: 'fresh',
      salt: 'salt',
    },
  });
  state.fetch.mockResolvedValue({
    type: 'wifi',
    isConnected: true,
    details: { isConnectionExpensive: false },
  });
  state.transfers.mockReturnValue([
    { song: { id: 'manual' }, resumeQuality: 'high' },
    { song: { id: 'automatic' } },
  ]);
});
it('reconstructs only interrupted manual requests for the secure account', async () => {
  expect(await state.execute!()).toBe(1);
  expect(state.transfers).toHaveBeenCalledWith('active');
  expect(state.download).toHaveBeenCalledTimes(1);
  expect(state.download).toHaveBeenCalledWith(
    'active',
    { id: 'manual' },
    'high',
    expect.stringContaining('t=fresh'),
    expect.objectContaining({ recoverable: true }),
  );
});
it('leaves work untouched while credentials are locked, absent or cellular is disallowed', async () => {
  state.load
    .mockRejectedValueOnce(new Error('locked'))
    .mockResolvedValueOnce(null);
  expect(await state.execute!()).toBe(2);
  expect(await state.execute!()).toBe(1);
  state.fetch.mockResolvedValue({ type: 'cellular', isConnected: true });
  expect(await state.execute!()).toBe(1);
  expect(state.download).not.toHaveBeenCalled();
});
