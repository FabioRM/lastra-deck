# Widget packages and SDK version 1

Use **Editor → Page builder → Widget package**. Choose a manifest or a `.lastrawidget` file. Review the package ID, version, capabilities, provider requirements and any conversion warnings. Adjust the settings and preview the page in both orientations. Applying adds a copy to the draft. Undo removes it. Save the profile to use it on the deck.

## Permissions and recovery

The editor starts a bundled Electron utility process for each discovery and review. It checks the complete manifest and all selectable settings. Before creating the draft, it compares the requested permissions with the list shown during discovery. A crash or eight-second timeout ends that request. Choose the file again or repeat Preview to launch a fresh process. Only two requests can run at once. There is no resident helper while the editor is idle.

Each newly imported widget has its own sandboxed frame with an opaque origin. Bridge v1 passes formatted display values and allows three media buttons on media cards. The parent checks the displayed revision, current track and enabled button before using the existing player controls. Artwork, private session handles, URLs and complete provider responses stay outside the frame. The compact view omits artwork and the playback timeline. Cards already imported as native widgets keep their original presentation.

The frame has no network access. Lastra can contact the configured weather provider or sensor server. Review these dependencies in the editor. Closing a page releases each port and provider subscription. A stalled frame gets one automatic retry. Choose **Restart widget** after a second failure or **Hide widget** to put it aside. To remove it permanently, delete that widget in the editor and save the page. Other widgets and keys stay in place.

## Offline authoring through MCP

Use `widget_package` with `operation` set to `providers` and an optional `query` to search supported schemas. Use `scaffold` with a `type`, then pass the returned `manifest` to `validate`, `preview` or `package`. The preview contains textual cards, fixture readings, cell positions and media key labels. It uses UTC for the local clock sample. Packaging returns the unsigned JSON text, suggested filename, UTF-8 size and SHA-256 digest. Save the exact text to preserve the digest. The tool works offline and cannot install, run or publish a package.

## Distribution review

The digest detects changes only when checked against a trusted copy. It makes no claim about the publisher. A future signed catalog would need an authenticated publisher key registry, key rotation and revocation, with the signature covering the exact bytes reviewed. Permission review remains necessary even for a verified publisher. Until these are available, use local review. The conformance suite covers all five provider templates, altered permissions, malformed settings, unsupported versions, crash and timeout handling, the frame's pinned code and the real Electron import flow.

## Build a package

From the repository root, with the project dependencies installed, run the following commands. Use an empty working directory name for your sample.

```sh
npm run widget -- init my-widget
npm run widget -- validate my-widget/manifest.json
npm run widget -- preview my-widget/manifest.json
npm run widget -- package my-widget/manifest.json my-widget.lastrawidget
```

The terminal preview prints the layout, settings and capabilities. The editor uses the actual page preview. The packager writes a single compact JSON document and refuses to replace an existing file. Adjacent files, scripts and dependencies are excluded. The format is unsigned. Only import packages from sources you trust.

## Manifest

See the [working sample](../extensions/lastra-widgets/sample/manifest.json) and the [shared validator](../src/shared/widget-packages.js). The maximum UTF-8 size is 64 KiB. Use `schemaVersion` 1, an ID of 3–63 lowercase letters, digits, dots or hyphens starting with a letter, a three-part numeric version and a name up to 40 characters. Declare all four arrays, even when empty. Component and setting IDs share one namespace and use up to 40 lowercase letters, digits or hyphens starting with a letter.

- **widgets** contains 1–12 entries. Each specifies an ID, a supported type, a feedback channel and a settings object. The imported widgets subscribe to their existing Lastra providers. The manifest cannot supply a callback.
- **settings** contains up to 16 parameters. Each declares an ID, label, 1–32 distinct choices and a default among those choices. Bind a widget field with `{"setting":"format"}` or assign a literal. The validator checks every choice against the destination field. All declared settings must be used.
- **actions** contains up to six Windows media keys. Each has an ID, label and a `media` command of `playpause`, `next` or `prev`. No embedded hotkeys, launch targets or shell commands are accepted.
- **capabilities** lists each required feedback channel once. Include `media` for media actions too. Adding the page uses the existing provider configuration and permissions. There is no external plugin process or third-party code execution.

| Widget type | Feedback and capability | Available settings |
| --- | --- | --- |
| `world-clock` | `clock` | `zone` and `format` |
| `system-metric` | `telemetry` | `metric` and `shape` |
| `now-playing` | `media` | `appearance` |
| `forecast` | `weather-location` | `days` |
| `air-quality` | `weather-location` | `scale` |

The [widget catalog](../src/shared/widget-layout.js) defines the choices and defaults. Weather cards use the configured location and can send its coordinates to the corresponding weather service. A media card can control a supported player. Telemetry uses local sensor readings.

## iCUE compatibility assessment

Run `npm run widget -- inspect-icue path/to/manifest.json` or choose the JSON manifest directly in the page builder. Use the extracted manifest only. Lastra does not unpack `.icuewidget` archives.

The [iCUE authoring documentation](https://github.com/Corsair-Labs/icue-widget-builder/tree/main/skills/icue-widget-builder/docs) describes HTML widgets, control definitions, permissions and providers. The [Windows runner](https://github.com/Corsair-Labs/iCUE-widget-runner-windows/blob/master/runner-v2.js) and [Raspberry Pi runner](https://github.com/Corsair-Labs/iCUE-widget-runner-RaspberryPi/blob/master/runner-v2.js) implement compatibility shims, including a sensor provider. Their bundled samples differ. The [Pi runner](https://github.com/Corsair-Labs/iCUE-widget-runner-RaspberryPi) also calls out rendering and audio processing costs. This assessment compares source and published examples. It does not certify either runtime on physical hardware.

| Source manifest | Native replacement | What changes |
| --- | --- | --- |
| [Flap Clock Calendar](https://github.com/Corsair-Labs/iCUE-widget-runner-windows/blob/master/widgets/Flap_Clock_Calendar/manifest.json) | World clock | Lastra supplies the clock, zone and format. The original calendar styling and animation are omitted. |
| [Air quality](https://github.com/Corsair-Labs/iCUE-widget-runner-RaspberryPi/blob/master/widgets/AirQuality_iCue_Sample/manifest.json) | Air quality | Lastra uses its own Open-Meteo settings. The original module is omitted and reported. |

The prototype recognises the two sample IDs at version 1.0.0 with a dashboard LCD target. IDs select a fixed replacement and do not authenticate the publisher. Lastra reports unsupported fields, interactive controls and permission requests before preview. It discards the original code, translations, assets, provider modules, settings and permission grants. Other versions, drawing pads, meters and arbitrary HTML widgets remain unsupported.
