import type { HAP, Logging, PlatformAccessory, Service } from 'homebridge';

import type { DeviceConfig } from '../config.js';
import type { WiimClient } from '../wiim/client.js';
import type { WiimInput } from '../wiim/inputs.js';
import type { Poller } from '../wiim/poller.js';
import type { DeviceState, StateStore } from '../wiim/state.js';

/** What a feature may use. Read from `store`, write through `client`. */
export interface FeatureContext {
  hap: HAP;
  log: Logging;
  config: DeviceConfig;
  client: WiimClient;
  store: StateStore;
  poller: Poller;
  /** Inputs this device has. */
  inputs: readonly WiimInput[];
  accessory: PlatformAccessory;
  /** The accessory's Television service. */
  tv: Service;
}

/** One capability of the device, exposed to HomeKit. */
export interface Feature {
  isSupported(): boolean;
  /** Adds services and handlers. Called once, before the accessory is published. */
  attach(): void;
  onStateChange?(changed: Partial<DeviceState>, state: Readonly<DeviceState>): void;
}

/** Makes Home show "No Response" for the characteristic being read or written. */
export function communicationError(hap: HAP): Error {
  return new hap.HapStatusError(hap.HAPStatus.SERVICE_COMMUNICATION_FAILURE);
}
