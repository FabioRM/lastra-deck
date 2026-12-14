# Home Assistant on the deck

Choose **Room overview** to group the latest readings by room. Each card shows the available count, lights on among reachable lights, climate mode and temperatures, plus the configured sensors. Use **View room** to reach scene and device controls with their usual permission checks. The summary uses the visible view's existing samples. It makes no additional requests.

For an always-on dashboard, run Lastra on a Windows mini PC with its own Home Assistant connection. The Home Assistant server and network must stay powered when the main desktop is off. Test this by closing the desktop connection and refreshing the room readings on the mini PC. [Optional connection to the main PC](companion.md)

For individual lights without a Home Assistant server, see [Direct lighting](local-lights.md).

Open **Apps → Home Assistant → Edit connection**. Lastra creates an empty `home-assistant.json` in the local data directory. No devices are discovered automatically. Choose up to 16 entities from your own instance. Example configuration follows.

```json
{
  "version": 1,
  "url": "https://home.example.org",
  "dashboard": "/lovelace/study",
  "entities": [
    { "room": "Study", "id": "light.desk", "favourite": true, "control": true, "confirm": false },
    { "room": "Study", "id": "scene.meeting", "control": true },
    { "room": "Study", "id": "cover.blinds", "control": true },
    { "room": "Study", "id": "switch.monitor", "control": true },
    { "room": "Hall", "id": "climate.hall" },
    { "room": "Hall", "id": "sensor.humidity", "name": "Humidity" }
  ]
}
```

Set `LASTRA_HA_TOKEN` in the environment of the Lastra process to a [Home Assistant access token](https://developers.home-assistant.io/docs/auth_api/#long-lived-access-token) for a dedicated account with the permissions you need. Restart Lastra to pick up environment changes. Keep the token out of the profile, connection file and URLs. Use an HTTPS origin or an HTTP server on loopback. The optional dashboard path opens on that same origin in your browser.

Select a room, **Favourites** or **Scenes**. Each entity displays its reported state and uses its friendly name unless you provide a local name. Lastra reads individual states through the [REST API](https://developers.home-assistant.io/docs/api/rest/) while the view is visible. Reads are shared for ten seconds. An unavailable entity loses its controls. An offline source can mean that the account lacks access.

## Control permissions

- All devices start in read-only mode. Enable `control` for individual lights, scenes, blinds or switches. Check what each switch powers and what each scene activates before enabling it.
- Commands require a second tap by default. Set `confirm` to `false` on an individual entity to act on the first tap. The **Stop** control for a moving blind always acts on the first tap when supported.
- [Lights](https://developers.home-assistant.io/docs/core/entity/light/) offer brightness, RGB presets and warm, midpoint and cool temperatures according to their advertised modes and Kelvin range. [Scenes](https://www.home-assistant.io/integrations/scene/) show the last activation reported by Home Assistant, which can be unknown before first use.
- [Covers](https://www.home-assistant.io/integrations/cover/) expose supported open, close and stop commands for blinds, curtains, shades and shutters. [Switches](https://www.home-assistant.io/integrations/switch/) expose on or off according to the current reading.
- Climate and environmental sensors stay read-only. Climate cards show the mode, current temperature, target or target range and running action when supplied. Temperatures use the Home Assistant instance's units.

Lastra checks the entity again immediately before sending a command. A change to the state, connection or controls invalidates pending confirmation. After sending, the view reads actual device state again. A slow device can still be moving on the first read. Later samples show the reported final state. Failed commands are never retried automatically.
