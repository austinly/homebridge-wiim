import type { Playback } from './client.js';
import type { WiimInput } from './inputs.js';

export interface DeviceState {
  online: boolean;
  /** Undefined until the device has reported an input we know. */
  input: WiimInput | undefined;
  playback: Playback;
  volume: number;
  muted: boolean;
}

export type StateListener = (changed: Partial<DeviceState>, state: Readonly<DeviceState>) => void;

/** Last known device state. State sources write to it; HomeKit features listen to it. */
export class StateStore {
  private state: DeviceState = { online: false, input: undefined, playback: 'stop', volume: 0, muted: false };
  private readonly listeners = new Set<StateListener>();

  get current(): Readonly<DeviceState> {
    return this.state;
  }

  /** Applies a patch and tells listeners about the fields that actually changed, if any. */
  update(patch: Partial<DeviceState>): void {
    const changed = Object.fromEntries(
      Object.entries(patch).filter(([key, value]) => this.state[key as keyof DeviceState] !== value),
    ) as Partial<DeviceState>;
    if (Object.keys(changed).length === 0) {
      return;
    }
    this.state = { ...this.state, ...changed };
    this.listeners.forEach((listener) => listener(changed, this.state));
  }

  /** Returns a function that removes the listener. */
  onChange(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
