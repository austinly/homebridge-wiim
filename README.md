# homebridge-wiim

A [Homebridge](https://homebridge.io) plugin that adds WiiM streamers to Apple Home as a TV-style tile
with an input picker. It was written to put a WiiM Ultra on its phono input from a Home scene, because
phono is the one input the Ultra does not switch to by itself.

- Pick any input from the tile, a scene, an automation or Siri
- Volume, mute and play/pause from the iPhone's Control Center remote
- Finds the WiiM by itself, and finds it again if its IP address changes
- Local only: no account, no cloud
- No runtime dependencies

Developed and tested with a WiiM Ultra. Other WiiM models use the same API but are untested.

## Install

Requires Homebridge 2. The plugin is not on npm, so build and install it from a checkout:

```sh
npm ci
npm pack
npm install -g ./austinly-homebridge-wiim-*.tgz
```

`npm pack` runs every check first. To update, pull, repeat these steps and restart Homebridge.

## Configure

With one WiiM, this is enough:

```json
{ "platform": "WiiM" }
```

For more than one, or to change the defaults, use the plugin's settings in the Homebridge UI or edit the config:

```json
{
  "platform": "WiiM",
  "devices": [
    {
      "host": "192.168.1.50",
      "inputs": [
        { "input": "phono", "name": "Turntable" },
        { "input": "udisk", "hidden": true }
      ]
    }
  ]
}
```

| Device option | Default | |
|---|---|---|
| `host` | found automatically | IP address. Required for each device if you have several |
| `name` | name in the WiiM app | |
| `pollInterval` | `5` | Seconds between status checks, at least 2 |
| `volumeStep` | `2` | Change per volume button press, 1 to 10 |
| `inputs` | `[]` | Renames or hides `wifi`, `bluetooth`, `line-in`, `optical`, `HDMI`, `phono` or `udisk` |

After the first connection, the plugin remembers each WiiM by its ID. If one stops responding, it searches the
local network for that ID and carries on at the new address, so no router reservation is needed. The search does
not cross VLANs or networks that block multicast; there, set `host` and reserve the address.

If you replace a WiiM with another one at the same address, delete `homebridge-wiim-addresses.json` from the
Homebridge storage folder and restart Homebridge.

Rename and hide inputs here rather than in the Home app, where changes are lost when Homebridge restarts.

Then restart Homebridge and pair the tile: in the Home app choose **Add Accessory**, then **More options**,
and enter the code from the Homebridge log. Like most TV plugins, this one publishes the TV as a separate
accessory rather than through the bridge. The "WiiM" bridge itself is empty and does not need pairing.

## Switch to vinyl with one tap

1. In the Home app, create a scene, add the WiiM and set its input to **Phono**.
2. Run the scene from the Home app, Siri or a Home automation, such as one triggered by a contact sensor on
   the turntable lid.
3. For an NFC tag or a widget, use a Shortcut that runs the scene. Shortcuts cannot choose a TV input directly.

## Limitations

- **The power button does nothing** and returns to on. The WiiM API documents no way to power back on.
- **Playing a record is not detected.** The phono input has no signal sensing.
- **Play/pause is ignored on phono.**
- Changes made on the device or in the WiiM app take up to `pollInterval` to appear.
- Phono is supported by WiiM's own SDK but missing from its public API document, so a firmware update could
  change it.

## Development

```sh
npm install
npm run check   # lint, types, tests and build
npm run build && npx homebridge -D -U .homebridge-dev -P .
```

The last line runs a separate Homebridge with its own pairing. Give it a `.homebridge-dev/config.json` with a
bridge username and port that differ from your real one, and disable the plugin there first: both would publish
the same WiiM under the same HomeKit ID.

| Path | Role |
|---|---|
| `src/wiim/` | API client, discovery, input mapping, state and polling. Knows nothing about HomeKit |
| `src/features/` | One file per HomeKit capability. Each reads from the state store and writes through the client |
| `src/accessories/` | Assembles features into an accessory |

To add a capability, add a client method and a feature, then list the feature in the accessory. Never change
the `id` of an input in `src/wiim/inputs.ts`: saved scenes refer to it.

### API references

- [WiiM's Python SDK](https://github.com/Linkplay2020/wiim)
- [Official HTTP API (PDF)](https://www.wiimhome.com/pdf/HTTP%20API%20for%20WiiM%20Products.pdf)
- [Community API reference](https://cvdlinden.github.io/wiim-httpapi/)

This project is not affiliated with WiiM or Linkplay.

## License

[MIT](LICENSE)
