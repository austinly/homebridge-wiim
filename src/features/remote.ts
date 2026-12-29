import type { CharacteristicValue } from 'homebridge';

import { communicationError, type Feature, type FeatureContext } from './feature.js';

/** The play/pause button of the iPhone remote. Other buttons have no WiiM equivalent. */
export class RemoteFeature implements Feature {
  constructor(private readonly context: FeatureContext) {}

  isSupported(): boolean {
    return true;
  }

  attach(): void {
    const { hap, tv } = this.context;
    tv.getCharacteristic(hap.Characteristic.RemoteKey).onSet((key) => this.press(key));
  }

  private async press(key: CharacteristicValue): Promise<void> {
    const { hap, client, log, poller, store } = this.context;
    if (key !== hap.Characteristic.RemoteKey.PLAY_PAUSE) {
      return;
    }
    if (store.current.input?.apiName === 'phono') {
      log.debug('Ignoring play/pause: a turntable cannot be paused from here');
      return;
    }
    try {
      await client.togglePlayPause();
    } catch (error) {
      log.error('Could not play or pause: %s', error instanceof Error ? error.message : error);
      throw communicationError(hap);
    }
    void poller.refresh();
  }
}
