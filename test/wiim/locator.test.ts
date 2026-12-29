import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { DeviceInfo } from '../../src/wiim/client.js';
import type { DiscoveredDevice } from '../../src/wiim/discovery.js';
import { Locator, type LocatorOptions } from '../../src/wiim/locator.js';

/** Which device answers at which address. */
let network: Record<string, string>;
const identify = vi.fn((host: string): Promise<DeviceInfo> => {
  const uuid = network[host];
  return uuid
    ? Promise.resolve({ uuid, name: uuid, model: '', firmware: '' })
    : Promise.reject(new Error(`${host} unreachable`));
});
const discover = vi.fn((): Promise<DiscoveredDevice[]> =>
  Promise.resolve(Object.entries(network).map(([host, uuid]) => ({ host, uuid }))),
);
const locator = (options: Partial<LocatorOptions>) =>
  new Locator({ host: undefined, uuid: undefined, identify, discover, ...options });

beforeEach(() => {
  vi.clearAllMocks();
  network = { old: 'MINE' };
});

it('does not search while the known address works', async () => {
  expect((await locator({ host: 'old', uuid: 'MINE' }).locate()).host).toBe('old');
  expect(discover).not.toHaveBeenCalled();
});

it('follows a device it has reached before to its new address', async () => {
  const mine = locator({ host: 'old' });
  await mine.locate();
  network = { new: 'MINE', other: 'THEIRS' };
  expect((await mine.locate()).host).toBe('new');
  discover.mockClear();
  await mine.locate();
  expect(discover).not.toHaveBeenCalled();
});

it('is not fooled when another WiiM takes over the old address', async () => {
  network = { old: 'THEIRS', new: 'MINE' };
  expect((await locator({ host: 'old', uuid: 'MINE' }).locate()).host).toBe('new');
});

it('never settles for another device', async () => {
  network = { other: 'THEIRS' };
  await expect(locator({ host: 'old', uuid: 'MINE' }).locate()).rejects.toThrow('old unreachable');
});

it('does not guess when a configured address has never worked', async () => {
  network = { other: 'THEIRS' };
  await expect(locator({ host: 'typo' }).locate()).rejects.toThrow('typo unreachable');
  expect(discover).not.toHaveBeenCalled();
});

describe('without an address', () => {
  it('uses the only device that is not taken', async () => {
    network = { a: 'MINE', b: 'THEIRS' };
    expect((await locator({ isTaken: ({ uuid }) => uuid === 'THEIRS' }).locate()).host).toBe('a');
  });

  it('asks for an address when there are several', async () => {
    network = { a: 'MINE', b: 'THEIRS' };
    await expect(locator({}).locate()).rejects.toThrow('found several devices (a, b)');
  });

  it('says so when there are none', async () => {
    network = {};
    await expect(locator({}).locate()).rejects.toThrow('no WiiM found');
  });
});
