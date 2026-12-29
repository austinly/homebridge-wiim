import type { DynamicPlatformPlugin, Logging, PlatformAccessory } from 'homebridge';

export class WiimPlatform implements DynamicPlatformPlugin {
  constructor(private readonly log: Logging) {}

  configureAccessory(accessory: PlatformAccessory): void {
    this.log.debug('Ignoring cached accessory %s', accessory.displayName);
  }
}
