import { setTimeout as sleep } from 'node:timers/promises';

import type { API, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';

import { setUpTvAccessory } from './accessories/tv.js';
import { parseDevices, type DeviceConfig } from './config.js';
import { PLUGIN_NAME } from './settings.js';
import { WiimClient, type DeviceInfo } from './wiim/client.js';
import { inputByApiName, type WiimInput } from './wiim/inputs.js';
import { Poller } from './wiim/poller.js';
import { StateStore } from './wiim/state.js';

const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;

export class WiimPlatform implements DynamicPlatformPlugin {
  private readonly published = new Set<string>();
  private readonly shutdown = new AbortController();

  constructor(
    private readonly log: Logging,
    config: PlatformConfig,
    private readonly api: API,
  ) {
    const devices = parseDevices(config, (message) => log.warn(message));
    api.on('didFinishLaunching', () => {
      devices.forEach((device) => void this.addDevice(device));
    });
    api.on('shutdown', () => this.shutdown.abort());
  }

  configureAccessory(accessory: PlatformAccessory): void {
    // TV accessories are published externally and never cached.
    this.log.debug('Ignoring cached accessory %s', accessory.displayName);
  }

  private async addDevice(config: DeviceConfig): Promise<void> {
    const { api, log, shutdown } = this;
    const client = new WiimClient(config.host);
    shutdown.signal.addEventListener('abort', () => client.close());

    const device = await this.connect(client, config.host);
    if (!device) {
      return;
    }
    const { info, inputs } = device;
    if (this.published.has(info.uuid)) {
      log.warn('%s is configured more than once; ignoring the duplicate', config.host);
      client.close();
      return;
    }
    this.published.add(info.uuid);

    const store = new StateStore();
    const poller = new Poller(client, store, log, { intervalMs: config.pollIntervalMs });
    shutdown.signal.addEventListener('abort', () => poller.stop());
    await poller.refresh();

    // Tied to the device rather than its address, so pairing and scenes survive an IP change.
    const uuid = api.hap.uuid.generate(`wiim:${info.uuid}`);
    const accessory = new api.platformAccessory(config.name ?? info.name, uuid, api.hap.Categories.TELEVISION);
    setUpTvAccessory({ hap: api.hap, log, config, client, store, poller, info, inputs, accessory });
    api.publishExternalAccessories(PLUGIN_NAME, [accessory]);
    poller.start();
    log.info('Added %s with inputs: %s', accessory.displayName, inputs.map(({ label }) => label).join(', '));
  }

  /** Retries until the device answers. Resolves to undefined if Homebridge shuts down first. */
  private async connect(
    client: WiimClient,
    host: string,
  ): Promise<{ info: DeviceInfo; inputs: WiimInput[] } | undefined> {
    const { signal } = this.shutdown;
    for (let delay = FIRST_RETRY_MS; !signal.aborted; delay = Math.min(delay * 2, MAX_RETRY_MS)) {
      try {
        const info = await client.getDeviceInfo();
        return { info, inputs: this.knownInputs(await client.getInputs()) };
      } catch (error) {
        if (!signal.aborted) {
          const reason = error instanceof Error ? error.message : String(error);
          this.log.warn('Could not reach the WiiM at %s, retrying in %ds: %s', host, delay / 1_000, reason);
          await sleep(delay, undefined, { signal }).catch(() => {});
        }
      }
    }
    return undefined;
  }

  private knownInputs(apiNames: string[]): WiimInput[] {
    return apiNames.flatMap((apiName) => {
      const input = inputByApiName(apiName);
      if (!input) {
        this.log.info('Skipping unsupported input "%s"', apiName);
      }
      return input ?? [];
    });
  }
}
