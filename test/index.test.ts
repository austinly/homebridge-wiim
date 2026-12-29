import { readFileSync } from 'node:fs';

import type { API } from 'homebridge';
import { expect, it, vi } from 'vitest';

import register from '../src/index.js';
import { WiimPlatform } from '../src/platform.js';

it('registers the platform under the package name', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { name: string };
  const registerPlatform = vi.fn();

  register({ registerPlatform } as unknown as API);

  expect(registerPlatform).toHaveBeenCalledWith(pkg.name, 'WiiM', WiimPlatform);
});
