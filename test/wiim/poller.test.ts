import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PlayerStatus } from '../../src/wiim/client.js';
import { Poller } from '../../src/wiim/poller.js';
import { StateStore } from '../../src/wiim/state.js';

const status = (mode: number): PlayerStatus => ({ mode, playback: 'play', volume: 40, muted: false });

const log = { info: vi.fn(), warn: vi.fn(), debug: vi.fn() };
const getPlayerStatus = vi.fn<() => Promise<PlayerStatus>>();
let store: StateStore;
let poller: Poller;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.resetAllMocks();
  getPlayerStatus.mockResolvedValue(status(49));
  store = new StateStore();
  poller = new Poller({ getPlayerStatus }, store, log, { intervalMs: 5_000 });
});

afterEach(() => {
  poller.stop();
  vi.useRealTimers();
});

describe('polling', () => {
  it('reads at once and then every interval', async () => {
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(store.current).toMatchObject({ online: true, volume: 40, input: { apiName: 'HDMI' } });

    await vi.advanceTimersByTimeAsync(4_999);
    expect(getPlayerStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(getPlayerStatus).toHaveBeenCalledTimes(2);
  });

  it('never overlaps reads, however slow the device is', async () => {
    const slow = Promise.withResolvers<PlayerStatus>();
    getPlayerStatus.mockReturnValueOnce(slow.promise);
    poller.start();
    void poller.refresh();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(1);

    slow.resolve(status(49));
    await vi.advanceTimersByTimeAsync(5_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(2);
  });

  it('stops', async () => {
    poller.start();
    await vi.advanceTimersByTimeAsync(0);
    poller.stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(1);
  });

  it('refreshes on demand only when the state is old', async () => {
    poller.start();
    await vi.advanceTimersByTimeAsync(500);
    void poller.refreshIfOlderThan(1_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(600);
    void poller.refreshIfOlderThan(1_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(2);
  });

  it('keeps the last input on an unknown mode and warns once', async () => {
    await poller.refresh();
    getPlayerStatus.mockResolvedValue(status(77));
    await poller.refresh();
    await poller.refresh();
    expect(store.current.input?.apiName).toBe('HDMI');
    expect(log.warn).toHaveBeenCalledTimes(1);
  });
});

describe('when the device is offline', () => {
  it('ignores a single failure', async () => {
    await poller.refresh();
    getPlayerStatus.mockRejectedValueOnce(new Error('blip'));
    await poller.refresh();
    expect(store.current.online).toBe(true);
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('backs off to a minute, logs once, and recovers', async () => {
    getPlayerStatus.mockRejectedValue(new Error('unreachable'));
    poller.start();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(store.current.online).toBe(false);
    expect(log.warn).toHaveBeenCalledTimes(1);

    getPlayerStatus.mockClear();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(getPlayerStatus).toHaveBeenCalledTimes(5);

    getPlayerStatus.mockResolvedValue(status(54));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(store.current).toMatchObject({ online: true, input: { apiName: 'phono' } });
    expect(log.info).toHaveBeenCalledExactlyOnceWith('WiiM is back online');
  });
});

describe('waitFor', () => {
  const onPhono = () => poller.waitFor((state) => state.input?.apiName === 'phono');

  it('resolves as soon as the change shows up', async () => {
    getPlayerStatus.mockResolvedValueOnce(status(49)).mockResolvedValueOnce(status(49)).mockResolvedValue(status(54));
    const confirmed = onPhono();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await confirmed).toBe(true);
    expect(getPlayerStatus).toHaveBeenCalledTimes(3);
  });

  it('gives up after five seconds', async () => {
    const confirmed = onPhono();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await confirmed).toBe(false);
  });
});
