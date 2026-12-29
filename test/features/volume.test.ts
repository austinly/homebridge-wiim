import { afterEach, beforeEach, expect, it } from 'vitest';

import { createTv, hap, type TestTv } from '../support/harness.js';

const { Mute, Volume, VolumeSelector } = hap.Characteristic;

let home: TestTv;
beforeEach(async () => {
  home = await createTv({ volumeStep: 3 });
});
afterEach(() => home.close());

const speaker = () => home.accessory.getService(hap.Service.TelevisionSpeaker)!;
const press = (direction: number) => home.set(VolumeSelector, direction, speaker());

it('steps up and down', async () => {
  await press(VolumeSelector.INCREMENT);
  expect(home.wiim.volume).toBe(43);
  await press(VolumeSelector.DECREMENT);
  expect(home.wiim.volume).toBe(40);
});

it('adds up quick presses', async () => {
  await Promise.all([1, 2, 3].map(() => press(VolumeSelector.INCREMENT)));
  expect(home.wiim.volume).toBe(49);
});

it('steps from the real level when the knob was turned meanwhile', async () => {
  home.wiim.volume = 10;
  await new Promise((resolve) => setTimeout(resolve, 1_050));
  await press(VolumeSelector.INCREMENT);
  expect(home.wiim.volume).toBe(13);
});

it('stops at the limits', async () => {
  home.wiim.volume = 1;
  await home.poller.refresh();
  await press(VolumeSelector.DECREMENT);
  await press(VolumeSelector.DECREMENT);
  expect(home.wiim.writes).toEqual(['setPlayerCmd:vol:0']);
});

it('mutes, and shows changes made elsewhere', async () => {
  await home.set(Mute, true, speaker());
  expect(home.wiim.muted).toBe(true);

  Object.assign(home.wiim, { muted: false, volume: 12 });
  await home.poller.refresh();
  expect(speaker().getCharacteristic(Mute).value).toBe(false);
  expect(speaker().getCharacteristic(Volume).value).toBe(12);
});

it('keeps working after a failed press', async () => {
  home.wiim.replyWith = 'Failed';
  await expect(press(VolumeSelector.INCREMENT)).rejects.toBe(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  home.wiim.replyWith = undefined;
  await press(VolumeSelector.INCREMENT);
  expect(home.wiim.volume).toBe(43);
});
