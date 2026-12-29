export type InputKind = 'network' | 'bluetooth' | 'analog' | 'digital' | 'hdmi' | 'usb';

export interface WiimInput {
  /** HomeKit identifier. Scenes store this number, so never change or reuse one. */
  id: number;
  /** Name used by the WiiM API. Case-sensitive. */
  apiName: string;
  /** Default name in Apple Home. */
  label: string;
  kind: InputKind;
}

export const INPUTS: readonly WiimInput[] = [
  { id: 1, apiName: 'wifi', label: 'Streaming', kind: 'network' },
  { id: 2, apiName: 'bluetooth', label: 'Bluetooth', kind: 'bluetooth' },
  { id: 3, apiName: 'line-in', label: 'Line In', kind: 'analog' },
  { id: 4, apiName: 'optical', label: 'Optical', kind: 'digital' },
  { id: 5, apiName: 'HDMI', label: 'HDMI', kind: 'hdmi' },
  { id: 6, apiName: 'phono', label: 'Phono', kind: 'analog' },
  { id: 7, apiName: 'udisk', label: 'USB', kind: 'usb' },
];

const PHYSICAL_MODES = new Map<number, string>([
  [11, 'udisk'],
  [40, 'line-in'],
  [41, 'bluetooth'],
  [43, 'optical'],
  [49, 'HDMI'],
  [54, 'phono'],
]);

/** Reported by a device that is following another in a multiroom group. */
const FOLLOWER_MODE = 99;

export function inputByApiName(apiName: string): WiimInput | undefined {
  return INPUTS.find((input) => input.apiName === apiName);
}

export function inputById(id: number): WiimInput | undefined {
  return INPUTS.find((input) => input.id === id);
}

/** The input a player mode belongs to, or undefined if the mode is unknown. */
export function inputForMode(mode: number): WiimInput | undefined {
  const physical = PHYSICAL_MODES.get(mode);
  if (physical) {
    return inputByApiName(physical);
  }
  // Below 40 are network sources: AirPlay, DLNA, WiiM playlists, Spotify, TIDAL and so on.
  return (mode >= 0 && mode < 40) || mode === FOLLOWER_MODE ? inputByApiName('wifi') : undefined;
}
