import https from 'node:https';

export interface DeviceInfo {
  uuid: string;
  name: string;
  model: string;
  firmware: string;
}

export type Playback = 'play' | 'pause' | 'stop' | 'loading';

export interface PlayerStatus {
  /** Raw numeric mode; see inputs.ts for what it means. */
  mode: number;
  playback: Playback;
  volume: number;
  muted: boolean;
}

export interface WiimClientOptions {
  port?: number;
  /** Deadline for a whole request, including time spent queued behind another one. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 3_000;

/**
 * Client for the local WiiM/LinkPlay HTTPS API. Knows nothing about HomeKit.
 *
 * Requests share one connection, so the device only ever handles one at a time.
 */
export class WiimClient {
  private readonly agent = new https.Agent({
    keepAlive: true,
    maxSockets: 1,
    // Devices use a self-signed LinkPlay certificate. Scoped to this agent only.
    rejectUnauthorized: false,
  });
  private readonly port: number;
  private readonly timeoutMs: number;

  constructor(
    /** May be changed if the device moves; applies from the next request. */
    public host: string,
    options: WiimClientOptions = {},
  ) {
    this.port = options.port ?? 443;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  async getDeviceInfo(): Promise<DeviceInfo> {
    const raw = await this.requestJson('getStatusEx');
    const uuid = text(raw.uuid);
    if (!uuid) {
      throw new Error('WiiM did not report a device UUID');
    }
    return {
      uuid,
      name: text(raw.DeviceName) || 'WiiM',
      model: text(raw.project) || 'WiiM',
      firmware: text(raw.firmware) || '0.0.0',
    };
  }

  /** API names of the inputs this device has, e.g. `phono`. */
  async getInputs(): Promise<string[]> {
    // The misspelling is the device's own.
    const { audioInput } = await this.requestJson('getAudioInputCapbility');
    if (!Array.isArray(audioInput)) {
      throw new Error('WiiM did not report its inputs');
    }
    return audioInput
      .map((input) => text((input as { mode?: unknown } | null)?.mode))
      .filter((mode) => mode !== '');
  }

  async getPlayerStatus(): Promise<PlayerStatus> {
    const raw = await this.requestJson('getPlayerStatus');
    const mode = integer(raw.mode);
    const volume = integer(raw.vol);
    if (mode === undefined || volume === undefined) {
      throw new Error('WiiM returned an incomplete player status');
    }
    return { mode, volume, playback: playback(raw.status), muted: text(raw.mute) === '1' };
  }

  /**
   * Asks the device to change input. It answers OK even when it ignores the request, so callers
   * must confirm the change through `getPlayerStatus`.
   */
  async switchInput(apiName: string): Promise<void> {
    await this.command(`setPlayerCmd:switchmode:${apiName}`);
  }

  async setVolume(volume: number): Promise<void> {
    await this.command(`setPlayerCmd:vol:${Math.min(100, Math.max(0, Math.round(volume)))}`);
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.command(`setPlayerCmd:mute:${muted ? 1 : 0}`);
  }

  async togglePlayPause(): Promise<void> {
    // Not idempotent: a repeat would undo it.
    await this.command('setPlayerCmd:onepause', { retry: false });
  }

  close(): void {
    this.agent.destroy();
  }

  private async command(command: string, options?: { retry: boolean }): Promise<void> {
    const reply = await this.request(command, options);
    if (reply.trim() !== 'OK') {
      throw new Error(`WiiM rejected ${command}: ${reply.slice(0, 80)}`);
    }
  }

  private async requestJson(command: string): Promise<Record<string, unknown>> {
    const reply = await this.request(command);
    let parsed: unknown;
    try {
      parsed = JSON.parse(reply);
    } catch {
      // Handled below, together with valid JSON of the wrong shape.
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error(`WiiM returned an unexpected reply to ${command}: ${reply.slice(0, 80)}`);
    }
    return parsed as Record<string, unknown>;
  }

  private request(command: string, { retry } = { retry: true }): Promise<string> {
    return new Promise((resolve, reject) => {
      const request = https.get(
        {
          host: this.host,
          port: this.port,
          path: `/httpapi.asp?command=${encodeURIComponent(command)}`,
          agent: this.agent,
          signal: AbortSignal.timeout(this.timeoutMs),
        },
        (response) => {
          let body = '';
          response.setEncoding('utf8');
          response.on('data', (chunk: string) => (body += chunk));
          response.on('error', reject);
          response.on('end', () => {
            if (response.statusCode === 200) {
              resolve(body);
            } else {
              reject(new Error(`WiiM answered ${command} with HTTP ${response.statusCode}`));
            }
          });
        },
      );
      request.on('error', (error: NodeJS.ErrnoException) => {
        // The device may close an idle connection just as we reuse it.
        if (retry && request.reusedSocket && error.code === 'ECONNRESET') {
          this.request(command, { retry: false }).then(resolve, reject);
        } else if (error.name === 'AbortError' || error.name === 'TimeoutError') {
          reject(new Error(`WiiM did not answer ${command} within ${this.timeoutMs} ms`));
        } else {
          reject(error);
        }
      });
    });
  }
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function integer(value: unknown): number | undefined {
  const parsed = Number.parseInt(text(value), 10);
  return Number.isNaN(parsed) ? undefined : parsed;
}

function playback(value: unknown): Playback {
  return value === 'play' || value === 'pause' || value === 'loading' ? value : 'stop';
}
