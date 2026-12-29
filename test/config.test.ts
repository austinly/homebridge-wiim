import { expect, it, vi } from 'vitest';

import { parseDevices } from '../src/config.js';

const parse = (devices: unknown, warn = vi.fn()) => parseDevices({ platform: 'WiiM', devices }, warn);

it('fills in defaults', () => {
  expect(parse([{ host: ' wiim.local ' }])).toEqual([
    { host: 'wiim.local', name: undefined, pollIntervalMs: 5_000, inputs: [] },
  ]);
});

it('does not poll faster than every two seconds', () => {
  expect(parse([{ host: 'a', pollInterval: 0.1 }])[0]?.pollIntervalMs).toBe(2_000);
});

it.each([undefined, 'nonsense', [{}], [null]])('warns instead of crashing on %j', (devices) => {
  const warn = vi.fn();
  expect(parse(devices, warn)).toEqual([]);
  expect(warn).toHaveBeenCalledOnce();
});
