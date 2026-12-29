import dgram from 'node:dgram';

import { afterEach, describe, expect, it } from 'vitest';

import { discoverDevices, linkPlayUuid } from '../../src/wiim/discovery.js';

const reply = (uuid: string): string =>
  `HTTP/1.1 200 OK\r\nUSN: uuid:${uuid}::urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n`;
const WIIM = 'FF000001-1111-2222-3333-4444FF000001';

describe('linkPlayUuid', () => {
  it('returns the ID that the HTTP API reports', () => {
    expect(linkPlayUuid(reply(WIIM))).toBe('FF0000011111222233334444');
  });

  it.each([
    ['another brand', reply('12345678-1111-2222-3333-444455556666')],
    ['a non-UUID name', 'USN: uuid:RINCON_000000000000::upnp:rootdevice'],
    ['garbage', 'hello'],
  ])('ignores %s', (_, message) => {
    expect(linkPlayUuid(message)).toBeUndefined();
  });
});

describe('discoverDevices', () => {
  let responder: dgram.Socket | undefined;
  afterEach(() => responder?.close());

  async function respondWith(...replies: string[]): Promise<{ address: string; port: number }> {
    const socket = (responder = dgram.createSocket('udp4'));
    socket.on('message', (_, { address, port }) => replies.forEach((text) => socket.send(text, port, address)));
    await new Promise<void>((resolve) => socket.bind(0, '127.0.0.1', resolve));
    return socket.address();
  }

  it('returns each WiiM once, with the address that answered', async () => {
    const target = await respondWith(reply(WIIM), reply('12345678-1111-2222-3333-444455556666'));
    expect(await discoverDevices({ target, from: ['127.0.0.1'], timeoutMs: 400 })).toEqual([
      { uuid: 'FF0000011111222233334444', host: '127.0.0.1' },
    ]);
  });

  it('still searches the other networks when one is unusable', async () => {
    const target = await respondWith(reply(WIIM));
    // 192.0.2.1 is reserved for documentation, so it can't be bound.
    expect(await discoverDevices({ target, from: ['192.0.2.1', '127.0.0.1'], timeoutMs: 100 })).toHaveLength(1);
  });
});
