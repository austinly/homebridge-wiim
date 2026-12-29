import { setTimeout as sleep } from 'node:timers/promises';

import type { Locator } from './locator.js';
import type { Poller, PollerLog } from './poller.js';
import type { StateStore } from './state.js';

export interface FollowerOptions {
  client: { host: string };
  locator: Pick<Locator, 'locate'>;
  poller: Pick<Poller, 'refresh'>;
  store: StateStore;
  log: PollerLog;
  signal: AbortSignal;
  onMoved: (host: string) => void;
  firstRetryMs?: number;
}

const MAX_RETRY_MS = 60_000;

/** Whenever the device goes offline, looks for it until it is back, at its old address or a new one. */
export function followDevice(options: FollowerOptions): void {
  let searching = false;
  options.store.onChange(({ online }) => {
    if (online === false && !searching) {
      searching = true;
      void search(options).finally(() => (searching = false));
    }
  });
}

async function search(options: FollowerOptions): Promise<void> {
  const { client, locator, poller, store, log, signal, onMoved } = options;
  let delay = options.firstRetryMs ?? 5_000;
  while (!signal.aborted && !store.current.online) {
    try {
      const { host } = await locator.locate();
      if (host !== client.host) {
        log.info(`WiiM moved from ${client.host} to ${host}`);
        client.host = host;
        onMoved(host);
      }
      if (await poller.refresh()) {
        return;
      }
    } catch (error) {
      log.debug(`Still looking for the WiiM: ${error instanceof Error ? error.message : String(error)}`);
    }
    await sleep(delay, undefined, { signal }).catch(() => {});
    delay = Math.min(delay * 2, MAX_RETRY_MS);
  }
}
