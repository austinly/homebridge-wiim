import { communicationError, type Feature, type FeatureContext } from './feature.js';

/** Long enough for Home to accept the write before it is corrected. */
const REVERT_MS = 500;

/**
 * Keeps the tile on. HomeKit requires a power control, but the WiiM API documents no way to power
 * back on, so turning the tile off deliberately sends nothing to the device.
 */
export class PowerFeature implements Feature {
  constructor(private readonly context: FeatureContext) {}

  isSupported(): boolean {
    return true;
  }

  attach(): void {
    const { hap, log, store, tv } = this.context;
    const { Active } = hap.Characteristic;
    tv.getCharacteristic(Active)
      .onGet(() => {
        if (!store.current.online) {
          throw communicationError(hap);
        }
        return Active.ACTIVE;
      })
      .onSet((value) => {
        if (value !== Active.ACTIVE) {
          log.debug('Ignoring request to turn off');
          setTimeout(() => tv.updateCharacteristic(Active, Active.ACTIVE), REVERT_MS).unref();
        }
      });
  }
}
