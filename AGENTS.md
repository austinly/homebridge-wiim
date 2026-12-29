# Agent guide

Homebridge plugin that shows WiiM streamers in Apple Home as a TV-style tile. Its main job is putting a WiiM Ultra
on **phono**, the one input the device never switches to by itself, from a Home scene. [README.md](README.md) covers
features, configuration and user-facing limits; this file covers what you need to change the code safely.

## Status

- v0.2.0 is installed and in use. The owner confirmed it works from the Home app.
- Checked on a real Ultra: input switching, status, discovery, and recovery from a simulated address change.
- Covered only by tests against the fake device: volume, mute and play/pause.
- Public at [austinly/homebridge-wiim](https://github.com/austinly/homebridge-wiim). Not on npm; `"private": true` is
  deliberate.

## Commands

```sh
npm install
npm run check                    # lint, types, tests, build; run before every commit
npx vitest run test/features     # one folder
npm pack                         # runs check, then builds the installable .tgz
```

Tests need `openssl` on the path: `test/support/fake-wiim.ts` creates a throwaway HTTPS certificate. TypeScript stays
on 6.0 until `typescript-eslint` supports 7.

## Architecture

```
platform.ts            startup: config -> Locator -> client, store, poller -> accessory
  wiim/                no HomeKit imports here
    client.ts          HTTPS commands, one connection, one request at a time
    inputs.ts          API names, player modes, HomeKit identifiers
    state.ts           last known state; notifies listeners of changed fields only
    poller.ts          the only source of state; waitFor() confirms a change
    discovery.ts       SSDP search
    locator.ts         finds a device by ID; follower.ts reruns it when the device goes offline
  features/            one file per HomeKit capability, implementing Feature
  accessories/tv.ts    assembles features into the TV accessory
  address-book.ts      remembers ID and address across restarts
```

Features read from `store` and write through `client`. Tests in `test/features` drive real HomeKit services through
`createTv()` in `test/support/harness.ts`.

## Rules that are easy to break

- **Never change or reuse an input `id`** in `inputs.ts`. Saved Home scenes store the number.
- **Never change how the accessory UUID is made** in `platform.ts` (`wiim:<device uuid>`). It would undo pairing and scenes.
- **An `OK` reply does not mean an input changed.** Confirm with `poller.waitFor()`.
- **Picking two inputs quickly must end on the last one.** `InputsFeature.pending` handles this; a test covers it.
- **Read the volume before stepping it.** Stepping from an old value can make the volume jump.
- **Identify devices by ID, not address.** Never fall back to a different device than the one known.
- **Do not import `homebridge` at runtime**, only its types. Use `api.hap`.

## Device behavior

| Fact | Detail |
|---|---|
| Transport | HTTPS on 443, self-signed certificate, no login. Port 80 is closed |
| Input names | Case-sensitive: `HDMI`, but `phono`. The API really does spell `getAudioInputCapbility` that way |
| Switching | Takes about 1 s; `getPlayerStatus` does not answer until it is done |
| Phono | Mode 54. In WiiM's SDK but not its public API document. No signal sensing, so a playing record can't be detected |
| `status` field | Can say `play` on a live input with nothing playing |
| Power | Shutdown is documented, power-on is not, so the tile's power button does nothing on purpose |
| EQ | The documented `EQGetStat` returns `Failed` on the Ultra. Find the newer command first |

API sources, most trusted first: [WiiM's Python SDK](https://github.com/Linkplay2020/wiim),
[official PDF](https://www.wiimhome.com/pdf/HTTP%20API%20for%20WiiM%20Products.pdf),
[community reference](https://cvdlinden.github.io/wiim-httpapi/), [pywiim](https://github.com/mjcumming/pywiim).

## Decisions already made

- **TV accessory:** it is the only practical HomeKit type with a picker whose entries we can name. Home scenes can set
  the input; Shortcuts can't directly, but can run a scene.
- **Published externally:** the usual approach for TV plugins, and it allows several WiiMs. The child bridge is empty
  for now and is kept for the controls below.
- **Polling every 5 s, not UPnP events:** simpler, and events would need a polling fallback anyway. Opening the tile and
  switching inputs both refresh sooner.
- **No runtime dependencies.**

## Possible next steps

Discussed with the owner, who chose to leave them for now. Don't start them unasked.

- A second, bridged "Controls" accessory per WiiM, with everything off by default:
  - a Phono switch, for Shortcuts and for triggering automations
  - a volume slider posing as a fan, where off means mute, with a maximum volume setting
  - later: presets, output selection, EQ
- This needs `FeatureContext` to stop assuming a TV service, and `configureAccessory` to restore cached accessories and
  remove disabled ones. It ignores them today.
- UPnP events as a second source of state beside the poller.

## Working on the owner's machine

The live Homebridge runs on the same Mac as this checkout, alongside unrelated plugins. Its config is
`~/.homebridge/config.json` and its log `~/.homebridge/homebridge.log`. The config holds credentials for other plugins:
don't print it whole.

- **Ask before** switching inputs or changing volume on the real device, installing, or restarting Homebridge. A restart
  takes every plugin down for several seconds. Reading status is fine.
- **Don't run a second Homebridge** for the same WiiM while the live one is running. Both would publish the same HomeKit
  ID. To test on the real network, run `dist/platform.js` with a stub `api` instead.
- **Install:** `npm pack`, then `npm install -g --omit=dev ./<file>.tgz`. Don't use `npm link`: the live service would run
  from this working folder. Back up the config before editing it, and keep the previous `.tgz` for rollback.
- **Restart** from the Homebridge UI. Without it, send `SIGTERM` to the `homebridge` process, not `hb-service`, which
  starts it again after about 5 s. Then check the log for `Added <name>` and that the other plugins came back.

## Git

- Conventional Commits, one logical change each, with tests in the same commit. Every commit passes `npm run check`.
- Don't push or publish to npm unless asked.
- The author is set in this repo's git config to a GitHub noreply address. Keep it.
- The repo is public. Keep real IP addresses, device IDs, pairing codes, personal emails and home paths out of
  code, tests, docs and commit messages.

Update this file when a change makes it wrong.
