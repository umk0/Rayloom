# Rayloom SDK v1

The SDK adds spatial effects and LED templates through a declarative JSON manifest. Rayloom validates the manifest, shows the declared controls in the editor and renders the output through the OpenRGB core.

Start with [Reactor](examples/reactor/manifest.json) or [Parameter Pulse](examples/parameter-pulse/manifest.json). For JavaScript-based effects, use the separate [HTML Canvas editor](../docs/CANVAS-EFFECTS.md).

## Create a pack

1. Copy the `sdk/examples/reactor` directory and set a unique reverse-domain ID, name, author and version.
2. Edit the three RGB expressions. Each output color channel is clamped to 0–1.
3. Run `node sdk/validate.mjs path/to/manifest.json`.
4. In Extensions, choose **Install from folder** and select the pack. Rayloom installs the validated manifest.
5. Choose the effect from the community section of the effect library, assign a group, adjust parameters and apply it.

Use Virtual Studio to test rendered colors. Virtual and physical profiles keep separate settings.

## Manifest

```json
{
  "schemaVersion": 1,
  "id": "com.example.depth",
  "name": "Depth",
  "version": "1.0.0",
  "author": "Example",
  "license": "GPL-2.0-or-later",
  "effects": [{
    "id": "depth",
    "name": "Depth",
    "rgb": [
      {"op":"fract","args":[{"op":"div","args":[{"var":"z"},200]}]},
      0.3,
      {"var":"health"}
    ]
  }],
  "templates": [
    {"id":"ring-12","name":"12 LED ring","kind":"ring","count":12,"radius":60}
  ]
}
```

An expression is a number, `{"var":"name"}` or `{"op":"operation","args":[...]}`. Effects can declare numeric ranges, colors, toggles and selections. See the [effect parameter contract](../docs/EFFECT-PARAMETERS.md) for examples.

| Variable | Value |
| --- | --- |
| `x`, `y`, `z` | World coordinates in mm after scaling, X → Y → Z rotation and translation |
| `t` | Seconds since the effect started |
| `index` | LED index in the selected group |
| `health`, `ammo` | Most recent game values in 0–1, initially 1 |
| `speed` | User speed in 0–10 |
| `scale` | User spatial scale in 1–2,000 mm |
| `brightness` | Overall brightness in 0–1, applied separately to the final result |

Binary operations are `add`, `sub`, `mul`, `div`, `min` and `max`. Unary operations are `sin`, `cos`, `abs`, `fract`, `clamp` and `sqrt`. Trigonometric angles are in radians. Division by zero returns 0. Applying `brightness` in the formula multiplies the final output twice.

A pack can include up to 32 effects and 64 templates. A channel can use up to 512 nodes at 16 levels of nesting. The manifest is limited to 256 KB. Templates can describe lines, rings and grids with 1–4,096 LEDs. Radius and spacing are in mm. Users choose the starting LED when applying a template.

## Game events

The optional receiver listens on `127.0.0.1:19421`. Send `POST /events` with the local token and a finite `health` or `ammo` value in 0–1.

```json
{"token":"LOCAL_TOKEN","event":{"name":"health","value":0.15}}
```

Keep `game-auth.json` and exported game configurations private. They contain the local authentication token. The `POST /gsi` adapter accepts compatible Game State Integration payloads, including `auth.token`, `player.state.health` and the active weapon's ammo values. The last event stays active until the next event or an engine restart.

## Runtime boundaries

The SDK executes declarative expressions with no file, network, Node or JavaScript access. Rayloom installs validated manifests atomically, rejects linked paths, and retains the previous pack if validation fails. A background worker computes frames and skips a frame when a previous output write is pending.

The workspace supports up to 128 components and 16,384 LEDs. The native core validates every target before writing colors. One spatial scene owns the selected lighting group at a time. When components overlap, the last component in layout order controls the shared LED.

## Port an OpenRGB plugin

Native plugins use the platform's C++ and Qt toolchain. Preserve OpenRGB Plugin API 5, IID, vtable and license notices. Use the existing `OnSDKCommand` bridge with validated JSON and keep Qt operations on its main thread. The Electron UI should expose a narrow, explicit IPC surface for each panel.

Keep compatible profiles readable. Verify start, stop, reconnect and clean shutdown on a virtual controller before testing physical devices. See the [plugin protocol](../docs/PLUGIN-PROTOCOL.md) and [contributor guide](../CONTRIBUTING.md).
