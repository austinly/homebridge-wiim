import type { PlatformConfig } from 'homebridge';

export interface InputConfig {
  /** API name of the input, e.g. `phono`. */
  input: string;
  name?: string;
  hidden?: boolean;
}

export interface DeviceConfig {
  /** Found by searching the network if undefined. */
  host?: string;
  /** Falls back to the name set in the WiiM app. */
  name?: string;
  pollIntervalMs: number;
  /** Volume change per button press, out of 100. */
  volumeStep: number;
  inputs: InputConfig[];
}

const DEFAULT_POLL_SECONDS = 5;
const MIN_POLL_SECONDS = 2;
const DEFAULT_VOLUME_STEP = 2;
const MAX_VOLUME_STEP = 10;

/**
 * Reads the hand-editable Homebridge config, skipping entries that can't work. With no devices listed,
 * returns one entry without a host, so that the only WiiM on the network works without any setup.
 */
export function parseDevices(config: PlatformConfig, warn: (message: string) => void): DeviceConfig[] {
  const listed: unknown = config.devices;
  const entries: unknown[] = Array.isArray(listed) && listed.length > 0 ? listed : [{}];
  const hosts = new Set<string | undefined>();
  return entries.flatMap((entry) => {
    const raw = record(entry);
    const host = string(raw.host);
    if (hosts.has(host)) {
      warn(host ? `Ignoring a second device with address ${host}` : 'Only one device can be listed without an address');
      return [];
    }
    hosts.add(host);
    return {
      host,
      name: string(raw.name),
      pollIntervalMs: 1_000 * Math.max(MIN_POLL_SECONDS, number(raw.pollInterval) ?? DEFAULT_POLL_SECONDS),
      volumeStep: Math.min(MAX_VOLUME_STEP, Math.max(1, Math.round(number(raw.volumeStep) ?? DEFAULT_VOLUME_STEP))),
      inputs: parseInputs(raw.inputs),
    };
  });
}

function parseInputs(value: unknown): InputConfig[] {
  return (Array.isArray(value) ? value : []).flatMap((entry: unknown) => {
    const raw = record(entry);
    const input = string(raw.input);
    return input ? { input, name: string(raw.name), hidden: raw.hidden === true } : [];
  });
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
