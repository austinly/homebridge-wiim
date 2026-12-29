import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { WiimClient } from '../../src/wiim/client.js';
import { FakeWiim } from '../support/fake-wiim.js';

let wiim: FakeWiim;
let client: WiimClient;

beforeEach(async () => {
  wiim = await new FakeWiim().start();
  client = new WiimClient('127.0.0.1', { port: wiim.port, timeoutMs: 300 });
});

afterEach(async () => {
  client.close();
  await wiim.stop();
});

describe('reads', () => {
  it('reads device info', async () => {
    expect(await client.getDeviceInfo()).toEqual({
      uuid: 'FF000000000000000000TEST',
      name: 'Fake WiiM',
      model: 'WiiM_Ultra',
      firmware: 'Linkplay.5.2.1',
    });
  });

  it('reads the available inputs', async () => {
    expect(await client.getInputs()).toContain('phono');
  });

  it('converts player status from strings', async () => {
    wiim.muted = true;
    expect(await client.getPlayerStatus()).toEqual({ mode: 49, playback: 'play', volume: 40, muted: true });
  });

  it.each(['unknown command', '[]', 'null', '{"mode":"49"}'])('rejects an unusable reply: %s', async (reply) => {
    wiim.replyWith = reply;
    await expect(client.getPlayerStatus()).rejects.toThrow('WiiM returned');
  });
});

describe('commands', () => {
  it('sends the documented command strings', async () => {
    await client.switchInput('phono');
    await client.setVolume(25);
    await client.setMuted(true);
    await client.togglePlayPause();
    expect(wiim.received).toEqual([
      'setPlayerCmd:switchmode:phono',
      'setPlayerCmd:vol:25',
      'setPlayerCmd:mute:1',
      'setPlayerCmd:onepause',
    ]);
  });

  it('keeps volume within 0 to 100', async () => {
    await client.setVolume(140);
    await client.setVolume(-5);
    expect(wiim.received).toEqual(['setPlayerCmd:vol:100', 'setPlayerCmd:vol:0']);
  });

  it('fails when the device does not answer OK', async () => {
    wiim.replyWith = 'Failed';
    await expect(client.setVolume(10)).rejects.toThrow('rejected');
  });
});

describe('connection', () => {
  it('sends concurrent requests over one connection', async () => {
    await Promise.all([client.getPlayerStatus(), client.getPlayerStatus(), client.getInputs()]);
    expect(wiim.connections).toBe(1);
  });

  it('gives up on a device that never answers', async () => {
    wiim.hang = true;
    await expect(client.getPlayerStatus()).rejects.toThrow('did not answer');
  });

  it('retries once when a reused connection was closed', async () => {
    await client.getPlayerStatus();
    wiim.resets = 1;
    await expect(client.getPlayerStatus()).resolves.toBeDefined();
  });

  it('never repeats play/pause, which would undo it', async () => {
    await client.getPlayerStatus();
    wiim.resets = 1;
    await expect(client.togglePlayPause()).rejects.toThrow();
    expect(wiim.writes).toHaveLength(1);
  });
});
