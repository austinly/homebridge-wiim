import type { DeviceInfo } from './client.js';
import type { DiscoveredDevice } from './discovery.js';

export interface Location {
  host: string;
  info: DeviceInfo;
}

export interface LocatorOptions {
  /** Address to try first: the last one that worked, or else the configured one. */
  host: string | undefined;
  /** ID of the device being looked for, once it has been reached. */
  uuid: string | undefined;
  identify: (host: string) => Promise<DeviceInfo>;
  discover: () => Promise<DiscoveredDevice[]>;
  /** Whether a discovered device already belongs to another config entry. */
  isTaken?: (device: DiscoveredDevice) => boolean;
}

/** Finds one device by its ID, wherever its address has moved to. */
export class Locator {
  private host: string | undefined;
  private uuid: string | undefined;

  constructor(private readonly options: LocatorOptions) {
    this.host = options.host;
    this.uuid = options.uuid;
  }

  /** Tries the last known address, then searches the network. Rejects if the device can't be found. */
  async locate(): Promise<Location> {
    let failure: Error | undefined;
    if (this.host !== undefined) {
      try {
        return await this.verify(this.host);
      } catch (error) {
        failure = error instanceof Error ? error : new Error(String(error));
      }
      if (this.uuid === undefined) {
        // Never reached before, so there is no ID to search for. Don't guess.
        throw failure;
      }
    }
    const match = this.choose(await this.options.discover());
    if (!match) {
      throw failure ?? new Error('no WiiM found on this network');
    }
    return this.verify(match.host);
  }

  private choose(devices: DiscoveredDevice[]): DiscoveredDevice | undefined {
    if (this.uuid !== undefined) {
      return devices.find(({ uuid }) => uuid === this.uuid);
    }
    const free = devices.filter((device) => !this.options.isTaken?.(device));
    if (free.length > 1) {
      const hosts = free.map(({ host }) => host).join(', ');
      throw new Error(`found several devices (${hosts}); add one entry per device and set its IP address`);
    }
    return free[0];
  }

  /** Checks that the device at `host` is the right one, because addresses get reassigned. */
  private async verify(host: string): Promise<Location> {
    const info = await this.options.identify(host);
    if (this.uuid !== undefined && info.uuid !== this.uuid) {
      throw new Error(`a different WiiM (${info.name}) is now at ${host}`);
    }
    this.host = host;
    this.uuid = info.uuid;
    return { host, info };
  }
}
