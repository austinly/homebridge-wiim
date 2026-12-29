import { expect, it, vi } from 'vitest';

import { parseDevices } from '../src/config.js';

const parse = (devices: unknown, warn = vi.fn()) => parseDevices({ platform: 'WiiM', devices }, warn);

it('fills in defaults', () => {
  expect(parse([{ host: ' wiim.local ' }])).toEqual([
    { host: 'wiim.local', name: undefined, pollIntervalMs: 5_000, volumeStep: 2, inputs: [] },
  ]);
});

it('does not poll faster than every two seconds', () => {
  expect(parse([{ host: 'a', pollInterval: 0.1 }])[0]?.pollIntervalMs).toBe(2_000);
});

it('limits the volume step, so one press cannot be a shock', () => {
  expect(parse([{ host: 'a', volumeStep: 50 }])[0]?.volumeStep).toBe(10);
  expect(parse([{ host: 'a', volumeStep: 0 }])[0]?.volumeStep).toBe(1);
});

it.each([undefined, 'nonsense', [], [{}], [null]])('searches for a device when none is described: %j', (devices) => {
  expect(parse(devices)).toEqual([expect.objectContaining({ host: undefined, inputs: [] })]);
});

it.each([
  [[{ host: 'a' }, { host: 'a' }]],
  [[{}, { name: 'Other' }]],
])('ignores entries that cannot be told apart: %j', (devices) => {
  const warn = vi.fn();
  expect(parse(devices, warn)).toHaveLength(1);
  expect(warn).toHaveBeenCalledOnce();
});
