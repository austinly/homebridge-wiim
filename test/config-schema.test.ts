import { readFileSync } from 'node:fs';

import { expect, it } from 'vitest';

import { PLATFORM_NAME } from '../src/settings.js';
import { INPUTS } from '../src/wiim/inputs.js';

interface Schema {
  pluginAlias: string;
  schema: {
    properties: {
      devices: {
        items: { properties: { inputs: { items: { properties: { input: { oneOf: { title: string; enum: string[] }[] } } } } } };
      };
    };
  };
}

const schema = JSON.parse(readFileSync(new URL('../config.schema.json', import.meta.url), 'utf8')) as Schema;

it('uses the registered platform name', () => {
  expect(schema.pluginAlias).toBe(PLATFORM_NAME);
});

it('lists every supported input under its default name', () => {
  const { oneOf } = schema.schema.properties.devices.items.properties.inputs.items.properties.input;
  expect(oneOf.map(({ title, enum: [apiName] }) => [apiName, title])).toEqual(
    INPUTS.map(({ apiName, label }) => [apiName, label]),
  );
});
