import { expect, it } from 'vitest';

import { INPUTS, inputForMode } from '../../src/wiim/inputs.js';

it('never changes HomeKit identifiers, because saved scenes refer to them', () => {
  expect(Object.fromEntries(INPUTS.map(({ apiName, id }) => [apiName, id]))).toEqual({
    wifi: 1,
    bluetooth: 2,
    'line-in': 3,
    optical: 4,
    HDMI: 5,
    phono: 6,
    udisk: 7,
  });
});

it.each([
  [40, 'line-in'],
  [41, 'bluetooth'],
  [43, 'optical'],
  [49, 'HDMI'],
  [54, 'phono'],
  [11, 'udisk'],
  [0, 'wifi'],
  [1, 'wifi'],
  [10, 'wifi'],
  [31, 'wifi'],
  [99, 'wifi'],
])('maps mode %i to %s', (mode, apiName) => {
  expect(inputForMode(mode)?.apiName).toBe(apiName);
});

it('does not guess at unknown modes', () => {
  expect(inputForMode(77)).toBeUndefined();
});
