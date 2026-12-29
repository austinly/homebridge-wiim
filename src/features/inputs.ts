import type { CharacteristicValue } from 'homebridge';

import type { InputKind, WiimInput } from '../wiim/inputs.js';
import type { DeviceState } from '../wiim/state.js';
import { communicationError, type Feature, type FeatureContext } from './feature.js';

/** Reads older than this trigger a background refresh, so opening the tile shows current state. */
const FRESH_MS = 1_000;

/** The input picker. */
export class InputsFeature implements Feature {
  /** Input being switched to, shown until the device confirms or refuses it. */
  private pending: WiimInput | undefined;

  constructor(private readonly context: FeatureContext) {}

  isSupported(): boolean {
    return this.context.inputs.length > 0;
  }

  attach(): void {
    const { hap, inputs, tv } = this.context;
    inputs.forEach((input) => this.addSource(input));
    tv.getCharacteristic(hap.Characteristic.ActiveIdentifier)
      .onGet(() => this.activeIdentifier())
      .onSet((value) => this.select(value));
  }

  onStateChange(changed: Partial<DeviceState>): void {
    if (!this.pending && (changed.input || changed.online)) {
      this.showCurrent();
    }
  }

  private addSource(input: WiimInput): void {
    const { hap, config, accessory, tv } = this.context;
    const { Characteristic } = hap;
    const custom = config.inputs.find(({ input: apiName }) => apiName === input.apiName);
    const name = custom?.name ?? input.label;
    const visibility = custom?.hidden
      ? Characteristic.CurrentVisibilityState.HIDDEN
      : Characteristic.CurrentVisibilityState.SHOWN;

    const source = accessory
      .addService(hap.Service.InputSource, name, input.apiName)
      .setCharacteristic(Characteristic.Identifier, input.id)
      .setCharacteristic(Characteristic.ConfiguredName, name)
      .setCharacteristic(Characteristic.IsConfigured, Characteristic.IsConfigured.CONFIGURED)
      .setCharacteristic(Characteristic.InputSourceType, this.sourceType(input.kind))
      .setCharacteristic(Characteristic.CurrentVisibilityState, visibility)
      .setCharacteristic(Characteristic.TargetVisibilityState, visibility);
    source.getCharacteristic(Characteristic.TargetVisibilityState).onSet((value) => {
      source.updateCharacteristic(Characteristic.CurrentVisibilityState, value);
    });
    tv.addLinkedService(source);
  }

  private sourceType(kind: InputKind): number {
    const { InputSourceType } = this.context.hap.Characteristic;
    switch (kind) {
      case 'hdmi':
        return InputSourceType.HDMI;
      case 'usb':
        return InputSourceType.USB;
      case 'network':
        return InputSourceType.APPLICATION;
      default:
        return InputSourceType.OTHER;
    }
  }

  private activeIdentifier(): number {
    const { hap, poller, store } = this.context;
    void poller.refreshIfOlderThan(FRESH_MS);
    if (!store.current.online) {
      throw communicationError(hap);
    }
    return (this.pending ?? store.current.input)?.id ?? 0;
  }

  private async select(value: CharacteristicValue): Promise<void> {
    const { hap, client, inputs, log, poller, store } = this.context;
    const input = inputs.find(({ id }) => id === value);
    if (!input) {
      throw new hap.HapStatusError(hap.HAPStatus.INVALID_VALUE_IN_REQUEST);
    }

    const alreadySwitching = this.pending !== undefined;
    this.pending = input;
    try {
      // Re-selecting the current input would interrupt the audio, so check what is current first.
      if (!alreadySwitching && (await poller.refresh()) && store.current.input === input) {
        this.finish(input);
        return;
      }
      if (this.pending !== input) {
        return; // Another input was picked during the check; sending this one now would undo it.
      }
      await client.switchInput(input.apiName);
    } catch (error) {
      log.error('Could not switch to %s: %s', input.label, error instanceof Error ? error.message : error);
      this.finish(input);
      throw communicationError(hap);
    }
    // Takes about a second, so don't keep HomeKit waiting for it.
    void this.confirm(input);
  }

  private async confirm(input: WiimInput): Promise<void> {
    const { log, poller } = this.context;
    const switched = await poller.waitFor((state) => state.input === input);
    if (this.pending !== input) {
      return; // Another input was picked meanwhile.
    }
    if (switched) {
      log.info('Switched to %s', input.label);
    } else {
      log.warn('WiiM accepted the switch to %s but did not change input', input.label);
    }
    this.finish(input);
  }

  private finish(input: WiimInput): void {
    if (this.pending === input) {
      this.pending = undefined;
      this.showCurrent();
    }
  }

  private showCurrent(): void {
    const { hap, store, tv } = this.context;
    if (store.current.input) {
      tv.updateCharacteristic(hap.Characteristic.ActiveIdentifier, store.current.input.id);
    }
  }
}
