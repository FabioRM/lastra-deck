# Desk scenes

Open Apps → Desk scenes. No connection is made until you scan, review a preset or enable effects. Start the OpenRGB SDK server on this computer and put the devices you want to use in a mode with per-LED colours. Choose **Scan OpenRGB**. Use only a trusted local server. Lastra uses the loopback interface and the configured port, 6742 by default.

**Edit scenes** opens `desk-lighting.json`. Copy the IDs from the scan into the file and save. Use the actual IDs of your saved workspaces and audio presets. Both are optional. A workspace can start applications and position their windows. Save the audio levels first in Audio presets. A scene can change speaker and microphone levels.

```json
{
  "version": 1,
  "port": 6742,
  "presets": [
    {
      "name": "Meeting",
      "devices": ["0123456789abcdef0123"],
      "color": "#fff3dd",
      "audio": "meeting",
      "workspace": "desk"
    },
    {
      "name": "Streaming",
      "devices": ["0123456789abcdef0123"],
      "color": "#2155ef"
    }
  ],
  "effects": {
    "cpu": { "enabled": false, "temperature": 80, "color": "#ff6600", "seconds": 5, "devices": ["0123456789abcdef0123"] },
    "timer": { "enabled": true, "color": "#22ddaa", "seconds": 3, "devices": ["0123456789abcdef0123"] },
    "alert": { "enabled": false, "color": "#ff2222", "seconds": 6, "devices": ["0123456789abcdef0123"] },
    "album": { "enabled": false, "color": "#dd44ff", "seconds": 4, "devices": ["0123456789abcdef0123"] }
  }
}
```

Refresh the view. Choose the colour swatch for a one-time adjustment or tap the named scene key directly. Review the devices, colour, audio levels and workspace before confirming within 15 seconds. The app rechecks the targets and applies lighting, audio and workspace in order. A failure stops later steps. Earlier steps may already have taken effect. The saved colour stays in place after a manual scene.

## Temporary effects

Tap the individual event controls to switch them on or off. Changes are saved and disarm the bridge. Choose **Enable effects** for this session. Use **Stop effects** to release it. Effects run for 1 to 120 seconds and do not interrupt one another. The CPU trigger rearms after cooling by more than two degrees. Service outages and hardware threshold alerts use the alert effect. The album trigger uses the configured colour on a new track with cover art when the Windows media view supplies it. No extra media or sensor polling is started.

Effects pause during recognised game sessions or when the game power saver is active. The app attempts to restore the prior LED colours on timeout, game detection, session lock, disabling effects and normal shutdown. If the device, active colour mode or colours changed, restoration stops to avoid overwriting another controller. If communication fails, verify the state in OpenRGB. No hardware profiles are flashed or deleted.

The [OpenRGB SDK](https://openrgb.org/sdk.html) adapter negotiates version 1 of the [network protocol](https://gitlab.com/CalcProgrammer1/OpenRGB/-/blob/master/NetworkProtocol.h). It supports complete devices that already accept per-LED colours. A scan does not change modes, resize zones or claim devices that have indistinguishable identities.
