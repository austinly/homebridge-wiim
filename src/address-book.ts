import { readFileSync, renameSync, writeFileSync } from 'node:fs';

export interface KnownDevice {
  uuid: string;
  host: string;
}

/** Remembers where each configured device was last seen, so it can be found again after a restart. */
export class AddressBook {
  private readonly entries: Map<string, KnownDevice>;

  constructor(
    readonly path: string,
    private readonly warn: (message: string) => void,
  ) {
    this.entries = new Map(Object.entries(read(path)).filter(([, value]) => isKnownDevice(value)));
  }

  get(key: string): KnownDevice | undefined {
    return this.entries.get(key);
  }

  set(key: string, device: KnownDevice): void {
    const known = this.entries.get(key);
    if (known?.uuid === device.uuid && known.host === device.host) {
      return;
    }
    this.entries.set(key, device);
    try {
      // Written aside and renamed, so that a crash can't leave half a file.
      writeFileSync(`${this.path}.tmp`, `${JSON.stringify(Object.fromEntries(this.entries), null, 2)}\n`);
      renameSync(`${this.path}.tmp`, this.path);
    } catch (error) {
      this.warn(`Could not save ${this.path}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

function read(path: string): Record<string, KnownDevice> {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, KnownDevice>) : {};
  } catch {
    return {}; // Missing on first run. If damaged, it is rebuilt on the next connection.
  }
}

function isKnownDevice(value: unknown): value is KnownDevice {
  const { uuid, host } = (value ?? {}) as Partial<KnownDevice>;
  return typeof uuid === 'string' && typeof host === 'string';
}
