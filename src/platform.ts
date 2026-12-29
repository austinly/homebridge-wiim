import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import type { API, DynamicPlatformPlugin, Logging, PlatformAccessory, PlatformConfig } from 'homebridge';

import { setUpTvAccessory } from './accessories/tv.js';
import { AddressBook } from './address-book.js';
import { parseDevices, type DeviceConfig } from './config.js';
import { PLUGIN_NAME } from './settings.js';
import { WiimClient, type DeviceInfo } from './wiim/client.js';
import { discoverDevices } from './wiim/discovery.js';
import { followDevice } from './wiim/follower.js';
import { inputByApiName, type WiimInput } from './wiim/inputs.js';
import { Locator, type Location } from './wiim/locator.js';
import { Poller } from './wiim/poller.js';
import { StateStore } from './wiim/state.js';

const FIRST_RETRY_MS = 5_000;
const MAX_RETRY_MS = 60_000;
const ADDRESS_FILE = 'homebridge-wiim-addresses.json';
/** Address book key of the device that is listed without a host. */
const AUTOMATIC = 'automatic';

export class WiimPlatform implements DynamicPlatformPlugin {
  private readonly published = new Set<string>();
  private readonly shutdown = new AbortController();
  private readonly devices: DeviceConfig[];
  private readonly addresses: AddressBook;

  constructor(
    private readonly log: Logging,
    config: PlatformConfig,
    private readonly api: API,
  ) {
    this.devices = parseDevices(config, (message) => log.warn(message));
    this.addresses = new AddressBook(join(api.user.storagePath(), ADDRESS_FILE), (message) => log.warn(message));
    api.on('didFinishLaunching', () => {
      this.devices.forEach((device) => void this.addDevice(device));
    });
    api.on('shutdown', () => this.shutdown.abort());
  }

  configureAccessory(accessory: PlatformAccessory): void {
    // TV accessories are published externally and never cached.
    this.log.debug('Ignoring cached accessory %s', accessory.displayName);
  }

  private async addDevice(config: DeviceConfig): Promise<void> {
    const { addresses, api, log, shutdown } = this;
    const key = config.host ?? AUTOMATIC;
    const known = addresses.get(key);
    const locator = new Locator({
      host: known?.host ?? config.host,
      uuid: known?.uuid,
      identify,
      discover: discoverDevices,
      isTaken: ({ uuid, host }) => this.published.has(uuid) || this.devices.some((device) => device.host === host),
    });

    const device = await this.connect(locator, config.host);
    if (!device) {
      return;
    }
    const { client, info, inputs } = device;
    if (this.published.has(info.uuid)) {
      log.warn('%s is configured more than once; ignoring the duplicate', info.name);
      client.close();
      return;
    }
    this.published.add(info.uuid);
    shutdown.signal.addEventListener('abort', () => client.close());

    const remember = (host: string): void => addresses.set(key, { uuid: info.uuid, host });
    remember(client.host);

    const store = new StateStore();
    const poller = new Poller(client, store, log, { intervalMs: config.pollIntervalMs });
    shutdown.signal.addEventListener('abort', () => poller.stop());
    await poller.refresh();
    followDevice({ client, locator, poller, store, log, signal: shutdown.signal, onMoved: remember });

    // Tied to the device rather than its address, so pairing and scenes survive an IP change.
    const uuid = api.hap.uuid.generate(`wiim:${info.uuid}`);
    const accessory = new api.platformAccessory(config.name ?? info.name, uuid, api.hap.Categories.TELEVISION);
    setUpTvAccessory({ hap: api.hap, log, config, client, store, poller, info, inputs, accessory });
    api.publishExternalAccessories(PLUGIN_NAME, [accessory]);
    poller.start();
    log.info(
      'Added %s at %s with inputs: %s',
      accessory.displayName,
      client.host,
      inputs.map(({ label }) => label).join(', '),
    );
  }

  /** Retries until the device answers. Resolves to undefined if Homebridge shuts down first. */
  private async connect(
    locator: Locator,
    configuredHost: string | undefined,
  ): Promise<{ client: WiimClient; info: DeviceInfo; inputs: WiimInput[] } | undefined> {
    const { signal } = this.shutdown;
    const label = configuredHost ? `the WiiM configured as ${configuredHost}` : 'a WiiM';
    for (let delay = FIRST_RETRY_MS; !signal.aborted; delay = Math.min(delay * 2, MAX_RETRY_MS)) {
      let client: WiimClient | undefined;
      try {
        const { host, info }: Location = await locator.locate();
        client = new WiimClient(host);
        return { client, info, inputs: this.knownInputs(await client.getInputs()) };
      } catch (error) {
        client?.close();
        if (!signal.aborted) {
          const reason = error instanceof Error ? error.message : String(error);
          this.log.warn('Could not connect to %s, retrying in %ds: %s', label, delay / 1_000, reason);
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

async function identify(host: string): Promise<DeviceInfo> {
  const client = new WiimClient(host);
  try {
    return await client.getDeviceInfo();
  } finally {
    client.close();
  }
}
