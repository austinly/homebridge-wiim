import { afterEach, beforeEach, expect, it } from 'vitest';

import { createTv, hap, type TestTv } from '../support/harness.js';

const { RemoteKey } = hap.Characteristic;

let home: TestTv;
beforeEach(async () => {
  home = await createTv();
});
afterEach(() => home.close());

it('plays and pauses', async () => {
  await home.set(RemoteKey, RemoteKey.PLAY_PAUSE);
  expect(home.wiim.writes).toEqual(['setPlayerCmd:onepause']);
});

it('leaves the turntable alone', async () => {
  home.wiim.mode = 54;
  await home.poller.refresh();
  await home.set(RemoteKey, RemoteKey.PLAY_PAUSE);
  expect(home.wiim.writes).toEqual([]);
});

it('ignores other buttons', async () => {
  await home.set(RemoteKey, RemoteKey.ARROW_UP);
  expect(home.wiim.writes).toEqual([]);
});
