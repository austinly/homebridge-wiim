import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo, Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const MODES: Record<string, number> = {
  wifi: 10,
  'line-in': 40,
  bluetooth: 41,
  optical: 43,
  HDMI: 49,
  phono: 54,
  udisk: 11,
};

let tls: { key: Buffer; cert: Buffer } | undefined;

/** Generated per run so that no private key is ever committed. */
function certificate(): { key: Buffer; cert: Buffer } {
  if (!tls) {
    const dir = mkdtempSync(join(tmpdir(), 'fake-wiim-'));
    const [key, cert] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
    execFileSync(
      'openssl',
      ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=fake', '-keyout', key, '-out', cert],
      { stdio: 'ignore' },
    );
    tls = { key: readFileSync(key), cert: readFileSync(cert) };
    rmSync(dir, { recursive: true });
  }
  return tls;
}

/** A WiiM Ultra stand-in that speaks the same HTTPS API. */
export class FakeWiim {
  mode = 49;
  status = 'play';
  volume = 40;
  muted = false;
  inputs = ['wifi', 'line-in', 'bluetooth', 'optical', 'phono', 'HDMI', 'udisk'];

  /** Answer OK to input switches without switching, as real devices can. */
  ignoreSwitches = false;
  /** Replaces the reply to every command. */
  replyWith: string | undefined;
  /** Never answer. */
  hang = false;
  /** Drop the connection instead of answering, this many times. */
  resets = 0;

  /** Every command received, in order. */
  readonly received: string[] = [];
  connections = 0;

  private readonly sockets = new Set<Socket>();
  private readonly server = https.createServer(certificate(), (request, response) => {
    const command = new URL(request.url ?? '/', 'https://fake').searchParams.get('command') ?? '';
    this.received.push(command);
    if (this.resets > 0) {
      this.resets--;
      request.socket.destroy();
    } else if (!this.hang) {
      response.end(this.replyWith ?? this.reply(command));
    }
  });

  constructor() {
    this.server.on('secureConnection', () => this.connections++);
    this.server.on('connection', (socket: Socket) => {
      this.sockets.add(socket);
      socket.on('close', () => this.sockets.delete(socket));
    });
  }

  /** Commands that change something, i.e. everything but reads. */
  get writes(): string[] {
    return this.received.filter((command) => !command.startsWith('get'));
  }

  get port(): number {
    return (this.server.address() as AddressInfo).port;
  }

  async start(port = 0): Promise<this> {
    await new Promise<void>((resolve) => this.server.listen(port, '127.0.0.1', resolve));
    return this;
  }

  async stop(): Promise<void> {
    const closed = new Promise((resolve) => this.server.close(resolve));
    this.sockets.forEach((socket) => socket.destroy());
    await closed;
  }

  private reply(command: string): string {
    const [name, action, value = ''] = command.split(':');
    switch (name) {
      case 'getStatusEx':
        return JSON.stringify({
          uuid: 'FF000000000000000000TEST',
          DeviceName: 'Fake WiiM',
          project: 'WiiM_Ultra',
          firmware: 'Linkplay.5.2.1',
        });
      case 'getAudioInputCapbility':
        return JSON.stringify({ ver: '1.0', audioInput: this.inputs.map((mode) => ({ mode })) });
      case 'getPlayerStatus':
        return JSON.stringify({
          mode: String(this.mode),
          status: this.status,
          vol: String(this.volume),
          mute: this.muted ? '1' : '0',
        });
      case 'setPlayerCmd':
        return this.playerCommand(action ?? '', value);
      default:
        return 'unknown command';
    }
  }

  private playerCommand(action: string, value: string): string {
    switch (action) {
      case 'switchmode':
        if (!this.ignoreSwitches) {
          this.mode = MODES[value] ?? this.mode;
        }
        return 'OK';
      case 'vol':
        this.volume = Number(value);
        return 'OK';
      case 'mute':
        this.muted = value === '1';
        return 'OK';
      case 'onepause':
        this.status = this.status === 'play' ? 'pause' : 'play';
        return 'OK';
      default:
        return 'unknown command';
    }
  }
}
