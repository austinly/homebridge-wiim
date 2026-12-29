import dgram from 'node:dgram';
import { networkInterfaces } from 'node:os';

export interface DiscoveredDevice {
  /** Same value as `DeviceInfo.uuid`. */
  uuid: string;
  host: string;
}

export interface DiscoveryOptions {
  timeoutMs?: number;
  /** Local addresses to search from. Defaults to every network this machine is on. */
  from?: string[];
  /** Where to send the search. Defaults to the SSDP multicast group. */
  target?: { address: string; port: number };
}

const SSDP = { address: '239.255.255.250', port: 1900 };
const RESEND_MS = 300;

/** Finds LinkPlay-based devices such as WiiM streamers on the local network, using SSDP. */
export async function discoverDevices(options: DiscoveryOptions = {}): Promise<DiscoveredDevice[]> {
  const { timeoutMs = 2_500, from = localAddresses(), target = SSDP } = options;
  const found = new Map<string, DiscoveredDevice>();
  await Promise.all(
    from.map((address) =>
      search(address, target, timeoutMs, (message, host) => {
        const uuid = linkPlayUuid(message);
        if (uuid) {
          found.set(uuid, { uuid, host });
        }
      }),
    ),
  );
  return [...found.values()];
}

/**
 * Extracts the device ID from an SSDP reply, or undefined if another kind of device sent it.
 *
 * LinkPlay advertises its 24-digit device ID followed by a repeat of the first 8 digits, which also
 * tells it apart from the TVs and speakers that answer the same search.
 */
export function linkPlayUuid(message: string): string | undefined {
  const advertised = /^USN:\s*uuid:([\da-f-]{36})/im.exec(message)?.[1]?.replaceAll('-', '').toUpperCase();
  return advertised?.startsWith('FF') && advertised.slice(24) === advertised.slice(0, 8)
    ? advertised.slice(0, 24)
    : undefined;
}

function search(
  from: string,
  target: { address: string; port: number },
  timeoutMs: number,
  onReply: (message: string, host: string) => void,
): Promise<void> {
  const request = Buffer.from(
    [
      'M-SEARCH * HTTP/1.1',
      `HOST: ${SSDP.address}:${SSDP.port}`,
      'MAN: "ssdp:discover"',
      'MX: 1',
      'ST: urn:schemas-upnp-org:device:MediaRenderer:1',
      '',
      '',
    ].join('\r\n'),
  );
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const timers: NodeJS.Timeout[] = [];
    let finished = false;
    const finish = (): void => {
      if (!finished) {
        finished = true;
        timers.forEach(clearTimeout);
        socket.close();
        resolve();
      }
    };
    // One unusable network, such as a VPN, must not stop the search on the others.
    socket.on('error', finish);
    socket.on('message', (message, { address }) => onReply(message.toString(), address));
    socket.bind(0, from, () => {
      const send = (): void => socket.send(request, target.port, target.address);
      send();
      // UDP is lossy, so ask twice.
      timers.push(setTimeout(send, RESEND_MS), setTimeout(finish, timeoutMs));
    });
  });
}

function localAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flatMap((addresses) => addresses ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address);
}
