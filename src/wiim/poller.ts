import { setTimeout as sleep } from 'node:timers/promises';

import type { PlayerStatus } from './client.js';
import { inputForMode } from './inputs.js';
import type { DeviceState, StateStore } from './state.js';

export interface PollerLog {
  info(message: string): void;
  warn(message: string): void;
  debug(message: string): void;
}

export interface PollerOptions {
  intervalMs: number;
  /** How often `waitFor` checks. */
  confirmIntervalMs?: number;
  /** How long `waitFor` keeps checking. */
  confirmTimeoutMs?: number;
}

const MAX_BACKOFF_MS = 60_000;
/** One failed request is usually a Wi-Fi blip, so wait for a second before reporting offline. */
const FAILURES_BEFORE_OFFLINE = 2;

/** Keeps a StateStore up to date by asking the device for its status. */
export class Poller {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private inFlight: Promise<boolean> | undefined;
  private failures = 0;
  private lastSuccess = -Infinity;
  private readonly reportedModes = new Set<number>();

  constructor(
    private readonly client: { getPlayerStatus(): Promise<PlayerStatus> },
    private readonly store: StateStore,
    private readonly log: PollerLog,
    private readonly options: PollerOptions,
  ) {}

  start(): void {
    if (!this.running) {
      this.running = true;
      void this.refresh();
    }
  }

  stop(): void {
    this.running = false;
    clearTimeout(this.timer);
  }

  /** Reads the status now. Never rejects; resolves to whether it worked. Concurrent calls share one read. */
  refresh(): Promise<boolean> {
    this.inFlight ??= this.read().finally(() => {
      this.inFlight = undefined;
      this.scheduleNext();
    });
    return this.inFlight;
  }

  /** Refreshes unless the state was read within `maxAgeMs`. Resolves to whether the state is that fresh. */
  refreshIfOlderThan(maxAgeMs: number): Promise<boolean> {
    return performance.now() - this.lastSuccess > maxAgeMs ? this.refresh() : Promise.resolve(true);
  }

  /** Checks frequently until the state satisfies `condition`. Resolves to false if it never does. */
  async waitFor(condition: (state: Readonly<DeviceState>) => boolean): Promise<boolean> {
    const deadline = performance.now() + (this.options.confirmTimeoutMs ?? 5_000);
    // A read that is already under way may predate the change being waited for.
    await this.inFlight;
    for (;;) {
      if ((await this.refresh()) && condition(this.store.current)) {
        return true;
      }
      if (performance.now() >= deadline) {
        return false;
      }
      await sleep(this.options.confirmIntervalMs ?? 500);
    }
  }

  private async read(): Promise<boolean> {
    try {
      this.succeeded(await this.client.getPlayerStatus());
      return true;
    } catch (error) {
      this.failed(error);
      return false;
    }
  }

  private succeeded({ mode, playback, volume, muted }: PlayerStatus): void {
    if (this.failures >= FAILURES_BEFORE_OFFLINE) {
      this.log.info('WiiM is back online');
    }
    this.failures = 0;
    this.lastSuccess = performance.now();

    const input = inputForMode(mode);
    if (!input && !this.reportedModes.has(mode)) {
      this.reportedModes.add(mode);
      this.log.warn(`WiiM reported unknown mode ${mode}; keeping the last known input`);
    }
    this.store.update({ online: true, playback, volume, muted, ...(input && { input }) });
  }

  private failed(error: unknown): void {
    this.failures++;
    const reason = error instanceof Error ? error.message : String(error);
    if (this.failures === FAILURES_BEFORE_OFFLINE) {
      this.log.warn(`WiiM is not responding: ${reason}`);
      this.store.update({ online: false });
    } else {
      this.log.debug(`Status check failed: ${reason}`);
    }
  }

  private scheduleNext(): void {
    clearTimeout(this.timer);
    if (this.running) {
      const { intervalMs } = this.options;
      const delay = Math.max(intervalMs, Math.min(MAX_BACKOFF_MS, intervalMs * 2 ** Math.max(0, this.failures - 1)));
      this.timer = setTimeout(() => void this.refresh(), delay);
    }
  }
}
