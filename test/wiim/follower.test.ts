import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { followDevice } from '../../src/wiim/follower.js';
import type { Location } from '../../src/wiim/locator.js';
import { StateStore } from '../../src/wiim/state.js';

const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
const locate = vi.fn<() => Promise<Location>>();
const onMoved = vi.fn();
const at = (host: string): Location => ({ host, info: { uuid: 'MINE', name: '', model: '', firmware: '' } });

let client: { host: string };
let store: StateStore;
let shutdown: AbortController;
const refresh = vi.fn(() => {
  const reached = client.host === 'new';
  store.update({ online: reached });
  return Promise.resolve(reached);
});

beforeEach(() => {
  vi.clearAllMocks();
  client = { host: 'old' };
  store = new StateStore();
  store.update({ online: true });
  shutdown = new AbortController();
  followDevice({
    client,
    locator: { locate },
    poller: { refresh },
    store,
    log,
    signal: shutdown.signal,
    onMoved,
    firstRetryMs: 5,
  });
});
afterEach(() => shutdown.abort());

it('switches to the new address and remembers it', async () => {
  locate.mockResolvedValue(at('new'));
  store.update({ online: false });
  await vi.waitFor(() => expect(store.current.online).toBe(true));
  expect(client.host).toBe('new');
  expect(onMoved).toHaveBeenCalledExactlyOnceWith('new');
});

it('keeps looking until the device is back', async () => {
  locate.mockRejectedValueOnce(new Error('gone')).mockRejectedValueOnce(new Error('gone')).mockResolvedValue(at('new'));
  store.update({ online: false });
  await vi.waitFor(() => expect(store.current.online).toBe(true));
  expect(locate).toHaveBeenCalledTimes(3);
});

it('stops looking when the device comes back by itself, and looks again next time', async () => {
  locate.mockRejectedValue(new Error('gone'));
  store.update({ online: false });
  await vi.waitFor(() => expect(locate).toHaveBeenCalled());
  store.update({ online: true });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const searches = locate.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(locate).toHaveBeenCalledTimes(searches);

  store.update({ online: false });
  await vi.waitFor(() => expect(locate.mock.calls.length).toBeGreaterThan(searches));
});

it('stops on shutdown', async () => {
  locate.mockRejectedValue(new Error('gone'));
  store.update({ online: false });
  await vi.waitFor(() => expect(locate).toHaveBeenCalled());
  shutdown.abort();
  await new Promise((resolve) => setTimeout(resolve, 20));
  const searches = locate.mock.calls.length;
  await new Promise((resolve) => setTimeout(resolve, 60));
  expect(locate).toHaveBeenCalledTimes(searches);
});
