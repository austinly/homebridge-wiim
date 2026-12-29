import type { CharacteristicValue } from 'homebridge';

import type { DeviceState } from '../wiim/state.js';
import { communicationError, type Feature, type FeatureContext } from './feature.js';

const FRESH_MS = 1_000;

/** Volume buttons while the iPhone remote is open, and mute. */
export class VolumeFeature implements Feature {
  /** Presses run one after another, so that quick ones add up. */
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly context: FeatureContext) {}

  isSupported(): boolean {
    return true;
  }

  attach(): void {
    const { hap, accessory, store, tv } = this.context;
    const { Characteristic, Service } = hap;
    const speaker = accessory
      .addService(Service.TelevisionSpeaker, `${accessory.displayName} Volume`, 'speaker')
      .setCharacteristic(Characteristic.Active, Characteristic.Active.ACTIVE)
      .setCharacteristic(Characteristic.VolumeControlType, Characteristic.VolumeControlType.ABSOLUTE)
      .setCharacteristic(Characteristic.Mute, store.current.muted)
      .setCharacteristic(Characteristic.Volume, store.current.volume);
    speaker.getCharacteristic(Characteristic.VolumeSelector).onSet((value) => this.press(value));
    speaker
      .getCharacteristic(Characteristic.Volume)
      .onGet(() => store.current.volume)
      .onSet((value) => this.write({ volume: Number(value) }));
    speaker
      .getCharacteristic(Characteristic.Mute)
      .onGet(() => store.current.muted)
      .onSet((value) => this.write({ muted: Boolean(value) }));
    tv.addLinkedService(speaker);
  }

  onStateChange({ volume, muted }: Partial<DeviceState>): void {
    const { hap, accessory } = this.context;
    const speaker = accessory.getService(hap.Service.TelevisionSpeaker);
    if (volume !== undefined) {
      speaker?.updateCharacteristic(hap.Characteristic.Volume, volume);
    }
    if (muted !== undefined) {
      speaker?.updateCharacteristic(hap.Characteristic.Mute, muted);
    }
  }

  private press(value: CharacteristicValue): Promise<void> {
    const { hap, config, poller, store } = this.context;
    const step = value === hap.Characteristic.VolumeSelector.INCREMENT ? config.volumeStep : -config.volumeStep;
    const press = this.queue.then(async () => {
      // Stepping from an outdated level could make the volume jump.
      if (!(await poller.refreshIfOlderThan(FRESH_MS))) {
        throw communicationError(hap);
      }
      const volume = Math.min(100, Math.max(0, store.current.volume + step));
      if (volume !== store.current.volume) {
        await this.write({ volume });
      }
    });
    this.queue = press.catch(() => {});
    return press;
  }

  private async write({ volume, muted }: { volume?: number; muted?: boolean }): Promise<void> {
    const { hap, client, log, store } = this.context;
    try {
      if (volume !== undefined) {
        await client.setVolume(volume);
        store.update({ volume });
      }
      if (muted !== undefined) {
        await client.setMuted(muted);
        store.update({ muted });
      }
    } catch (error) {
      log.error('Could not change volume: %s', error instanceof Error ? error.message : error);
      throw communicationError(hap);
    }
  }
}
