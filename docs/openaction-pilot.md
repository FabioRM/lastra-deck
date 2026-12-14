# OpenAction compatibility pilot

The [Break card plugin](../test/fixtures/openaction/org.lastra.break.sdPlugin/manifest.json) is a first-party MIT example for testing a small [OpenAction](https://openaction.amankhanna.me/) host. It is included with the source checkout. Neither the host nor the plugin is installed with Lastra. The desktop app does not load external plugin directories. This test does not certify third-party plugins or other hosts.

## Reproduce the test

Run `npm run check:electron` from the checkout with development dependencies installed. The [test host](../scripts/openaction-pilot.js) discovers the fixed example folder, verifies regular files, checks the manifest version and resolves its single keypad action and inspector. The client runs as HTML in a sandboxed Electron window. A separate window hosts the inspector. Each uses a temporary session with no Lastra preload, Node integration, permission requests, popups or unrestricted networking.

A temporary WebSocket listener binds to loopback. A fresh registration identifier is consumed once for each role. The host checks context IDs, limits message size, and allows only one short inspector label, a title and two state values. The test changes the label to Coffee, sends a key press and release, removes the placement and verifies that a later press on the removed placement has no effect. All sockets and windows close at the end. See the [manifest](https://openaction.amankhanna.me/manifest.html) and [registration protocol](https://openaction.amankhanna.me/api/registration.html).

Unsupported features include executable and native plugins, arbitrary WebSocket destinations, binary messages, global settings, images supplied at runtime, encoder events, profile switching, application monitoring, file access, link opening and persistent settings. The example uses its own artwork and ordinary browser APIs. The development host uses the repository's Node and Electron versions plus the MIT-licensed `ws` development dependency. No third-party plugin code or assets are redistributed.

## Integration cost

| Route | Work in Lastra | Additional runtime and limitations |
| --- | --- | --- |
| Built-in provider | Own the app-specific state, commands, confirmation, UI and tests. | Runs with Lastra. Best fit for native permissions and precise state readback. |
| [OSC or MIDI mapping](control-surfaces.md) | Bind a registered action or volume control and define feedback. | Needs a local OSC peer or a MIDI device. Low setup cost for one control, with explicit port ownership and release. |
| OpenAction pilot | Discover a manifest, host two isolated documents, register clients and manage context, state, settings and teardown. | Requires a compatible plugin and a host. Supporting arbitrary native plugins would also require process isolation, permissions, per-plugin licenses and recovery. |
| [Satellite](bitfocus-satellite.md) | Maintain one surface session and show text and colour updates from the host. | Companion supplies the device integrations and button layouts. Host availability and truthful tally matter. |
| [iCUE replacement](widget-packages.md) | Recognize selected manifests and use reviewed native equivalents. | Retains a small declarative subset. Original scripts and artwork are excluded. |

For a single native action the bundled provider has fewer lifecycle boundaries. Prefer a mapped input for an existing controller and Satellite for an existing production setup. Wider OpenAction support needs independently reviewed packages, real cross-host tests and a separate distribution policy.
