import type { HAP, Logging, PlatformAccessory } from 'homebridge';

import type { DeviceConfig } from '../config.js';
import type { Feature, FeatureContext } from '../features/feature.js';
import { InputsFeature } from '../features/inputs.js';
import { PowerFeature } from '../features/power.js';
import { RemoteFeature } from '../features/remote.js';
import { VolumeFeature } from '../features/volume.js';
import type { DeviceInfo, WiimClient } from '../wiim/client.js';
import type { WiimInput } from '../wiim/inputs.js';
import type { Poller } from '../wiim/poller.js';
import type { StateStore } from '../wiim/state.js';

export interface TvAccessoryOptions {
  hap: HAP;
  log: Logging;
  config: DeviceConfig;
  client: WiimClient;
  store: StateStore;
  poller: Poller;
  info: DeviceInfo;
  inputs: readonly WiimInput[];
  accessory: PlatformAccessory;
}

/** Builds the TV-style tile: the Television service plus every supported feature. */
export function setUpTvAccessory({ info, ...options }: TvAccessoryOptions): void {
  const { hap, accessory, store } = options;
  const { Characteristic, Service } = hap;

  (accessory.getService(Service.AccessoryInformation) ?? accessory.addService(Service.AccessoryInformation))
    .setCharacteristic(Characteristic.Manufacturer, 'WiiM')
    .setCharacteristic(Characteristic.Model, info.model)
    .setCharacteristic(Characteristic.SerialNumber, info.uuid)
    .setCharacteristic(Characteristic.FirmwareRevision, info.firmware.replace(/^\D+/, '') || '0.0.0');

  const tv = accessory
    .addService(Service.Television, accessory.displayName, 'tv')
    .setCharacteristic(Characteristic.ConfiguredName, accessory.displayName)
    .setCharacteristic(Characteristic.SleepDiscoveryMode, Characteristic.SleepDiscoveryMode.ALWAYS_DISCOVERABLE)
    // Home only offers the input picker while the TV is on.
    .setCharacteristic(Characteristic.Active, Characteristic.Active.ACTIVE);
  tv.setPrimaryService(true);

  const context: FeatureContext = { ...options, tv };
  const features: Feature[] = [
    new PowerFeature(context),
    new InputsFeature(context),
    new VolumeFeature(context),
    new RemoteFeature(context),
  ];

  for (const feature of features.filter((candidate) => candidate.isSupported())) {
    feature.attach();
    store.onChange((changed, state) => feature.onStateChange?.(changed, state));
  }
  if (store.current.input) {
    tv.updateCharacteristic(Characteristic.ActiveIdentifier, store.current.input.id);
  }
}
