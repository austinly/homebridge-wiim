import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { AddressBook } from '../src/address-book.js';

const device = { uuid: 'MINE', host: 'new' };
const warn = vi.fn();
let dir: string;
let path: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'wiim-'));
  path = join(dir, 'addresses.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('remembers devices across restarts', () => {
  new AddressBook(path, warn).set('configured', device);
  expect(new AddressBook(path, warn).get('configured')).toEqual(device);
  expect(readdirSync(dir)).toEqual(['addresses.json']);
});

it.each(['', '{"configured":', 'null', '{"configured":null}', '{"configured":{"host":5}}'])(
  'starts afresh from a damaged file: %s',
  (content) => {
    writeFileSync(path, content);
    expect(new AddressBook(path, warn).get('configured')).toBeUndefined();
  },
);

it('keeps working when it cannot save', () => {
  const book = new AddressBook(join(dir, 'missing', 'addresses.json'), warn);
  book.set('configured', device);
  expect(book.get('configured')).toEqual(device);
  expect(warn).toHaveBeenCalledOnce();
});
