import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTv, hap, type TestTv } from '../support/harness.js';

const { Active } = hap.Characteristic;

let home: TestTv;
beforeEach(async () => {
  home = await createTv();
});
afterEach(() => home.close());

it('returns to on without sending anything to the device', async () => {
  await home.set(Active, Active.INACTIVE);
  await vi.waitFor(() => expect(home.tv.getCharacteristic(Active).value).toBe(Active.ACTIVE));
  await home.set(Active, Active.ACTIVE);
  expect(home.wiim.writes).toEqual([]);
});

it('shows no response while offline', async () => {
  home.store.update({ online: false });
  await expect(home.get(Active)).rejects.toBe(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
});
