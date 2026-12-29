import * as hap from '@homebridge/hap-nodejs';
import type { CharacteristicValue, Logging, PlatformAccessory, WithUUID } from 'homebridge';
import { vi } from 'vitest';

import { setUpTvAccessory } from '../../src/accessories/tv.js';
import { parseDevices } from '../../src/config.js';
import { WiimClient } from '../../src/wiim/client.js';
import { inputByApiName } from '../../src/wiim/inputs.js';
import { Poller } from '../../src/wiim/poller.js';
import { StateStore } from '../../src/wiim/state.js';
import { FakeWiim } from './fake-wiim.js';

export { hap };

export function fakeLog() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() };
}

/** A TV tile built from real HomeKit services and connected to a fake WiiM. */
export async function createTv(deviceConfig: Record<string, unknown> = {}) {
  const wiim = await new FakeWiim().start();
  const [config] = parseDevices(
    { platform: 'WiiM', devices: [{ host: '127.0.0.1', ...deviceConfig }] },
    () => {},
  );
  const client = new WiimClient('127.0.0.1', { port: wiim.port, timeoutMs: 300 });
  const store = new StateStore();
  const log = fakeLog();
  const poller = new Poller(client, store, log, { intervalMs: 60_000, confirmIntervalMs: 10, confirmTimeoutMs: 100 });
  await poller.refresh();

  const accessory = new hap.Accessory('Test WiiM', hap.uuid.generate('test'));
  setUpTvAccessory({
    hap,
    log: log as unknown as Logging,
    config: config!,
    client,
    store,
    poller,
    info: await client.getDeviceInfo(),
    inputs: (await client.getInputs()).map((name) => inputByApiName(name)!),
    accessory: accessory as unknown as PlatformAccessory,
  });
  wiim.received.length = 0;

  const tv = accessory.getService(hap.Service.Television)!;
  type CharacteristicType = WithUUID<new () => hap.Characteristic>;
  return {
    wiim,
    store,
    poller,
    log,
    accessory,
    tv,
    /** Reads or writes the way the Home app does. */
    get: (type: CharacteristicType, service = tv) => service.getCharacteristic(type).handleGetRequest(),
    set: (type: CharacteristicType, value: CharacteristicValue, service = tv) =>
      service.getCharacteristic(type).handleSetRequest(value),
    close: async () => {
      poller.stop();
      client.close();
      await wiim.stop();
    },
  };
}

export type TestTv = Awaited<ReturnType<typeof createTv>>;
