import { afterEach, describe, expect, it, vi } from 'vitest';

import { createTv, hap, type TestTv } from '../support/harness.js';

const { ActiveIdentifier, ConfiguredName, CurrentVisibilityState, Identifier } = hap.Characteristic;
const HDMI = 5;
const PHONO = 6;

let home: TestTv;
const inputSources = () => home.tv.linkedServices.filter(({ UUID }) => UUID === hap.Service.InputSource.UUID);
afterEach(() => home.close());

const shown = () => home.tv.getCharacteristic(ActiveIdentifier).value;

describe('input list', () => {
  it('offers every input the device has', async () => {
    home = await createTv();
    const sources = inputSources().map((source) => [
      source.getCharacteristic(Identifier).value,
      source.getCharacteristic(ConfiguredName).value,
    ]);
    expect(sources).toEqual([
      [1, 'Streaming'],
      [3, 'Line In'],
      [2, 'Bluetooth'],
      [4, 'Optical'],
      [6, 'Phono'],
      [5, 'HDMI'],
      [7, 'USB'],
    ]);
  });

  it('applies custom names and hides inputs', async () => {
    home = await createTv({
      inputs: [
        { input: 'phono', name: 'Turntable' },
        { input: 'udisk', hidden: true },
      ],
    });
    const source = (id: number) =>
      inputSources().find((service) => service.getCharacteristic(Identifier).value === id)!;
    expect(source(PHONO).getCharacteristic(ConfiguredName).value).toBe('Turntable');
    expect(source(PHONO).getCharacteristic(CurrentVisibilityState).value).toBe(CurrentVisibilityState.SHOWN);
    expect(source(7).getCharacteristic(CurrentVisibilityState).value).toBe(CurrentVisibilityState.HIDDEN);
  });
});

describe('switching', () => {
  it('switches the device and shows the new input', async () => {
    home = await createTv();
    await home.set(ActiveIdentifier, PHONO);
    expect(home.wiim.writes).toEqual(['setPlayerCmd:switchmode:phono']);
    expect(await home.get(ActiveIdentifier)).toBe(PHONO);
    await vi.waitFor(() => expect(home.log.info).toHaveBeenCalledWith('Switched to %s', 'Phono'));
    expect(home.store.current.input?.apiName).toBe('phono');
  });

  it('does not interrupt an input that is already active', async () => {
    home = await createTv();
    await home.set(ActiveIdentifier, HDMI);
    expect(home.wiim.writes).toEqual([]);
  });

  it('switches when the input was changed elsewhere since the last poll', async () => {
    home = await createTv();
    home.wiim.mode = 54;
    await home.set(ActiveIdentifier, HDMI);
    expect(home.wiim.writes).toEqual(['setPlayerCmd:switchmode:HDMI']);
  });

  it('shows the real input when the device says OK but does not switch', async () => {
    home = await createTv();
    home.wiim.ignoreSwitches = true;
    await home.set(ActiveIdentifier, PHONO);
    await vi.waitFor(() => expect(home.log.warn).toHaveBeenCalled());
    expect(shown()).toBe(HDMI);
    expect(await home.get(ActiveIdentifier)).toBe(HDMI);
  });

  it('settles on the last input when several are picked quickly', async () => {
    home = await createTv();
    await Promise.all([home.set(ActiveIdentifier, 3), home.set(ActiveIdentifier, PHONO)]);
    await vi.waitFor(() => expect(home.log.info).toHaveBeenCalledWith('Switched to %s', 'Phono'));
    expect(home.wiim.mode).toBe(54);
    expect(shown()).toBe(PHONO);
  });

  it('reports a failure to HomeKit when the device is unreachable', async () => {
    home = await createTv();
    await home.wiim.stop();
    await expect(home.set(ActiveIdentifier, PHONO)).rejects.toBe(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
    expect(shown()).toBe(HDMI);
    await home.wiim.start();
  });
});

describe('changes made elsewhere', () => {
  it('shows them after a poll', async () => {
    home = await createTv();
    home.wiim.mode = 54;
    await home.poller.refresh();
    expect(shown()).toBe(PHONO);
  });

  it('shows no response while offline', async () => {
    home = await createTv();
    home.store.update({ online: false });
    await expect(home.get(ActiveIdentifier)).rejects.toBe(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
  });
});
