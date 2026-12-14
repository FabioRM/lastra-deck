# Direct lighting on a trusted LAN

Open **Apps → Local lights → Edit connection**. All providers start off. Lastra creates an empty `local-lights.json`. Enable only the devices you own. The following example permits manual discovery for two providers and leaves the example light disabled.

```json
{
  "version": 1,
  "discover": ["wled", "lifx"],
  "devices": [
    {
      "id": "light.desk",
      "kind": "wled",
      "host": "192.168.10.45",
      "room": "Study",
      "name": "Desk",
      "enabled": false,
      "control": false,
      "favourite": true
    }
  ]
}
```

**Search LAN** sends a short discovery request only for the selected provider. Addresses are suggestions. Verify the device locally before adding it. A router, firewall or separate VLAN can prevent discovery. A known private IPv4 address also works. Use reserved addresses on a trusted network, especially for devices that lack authentication. Lastra accepts up to twelve entries with unique IDs starting with `light.` and containing lowercase letters, digits or underscores after the dot.

Set `enabled` to true for polling while the view is visible. Enable `control` separately to show the same power, brightness, colour and temperature buttons as in [Home Assistant](home-assistant.md). Use `color: false` for white bulbs. Supply `"white": [2700, 6500]` only when that matches the actual device range. Leave it out for WLED. Check the refreshed state after each command, especially after a network interruption. Multi-command changes can partially complete.

| Kind | Setup and scope |
| --- | --- |
| `hue` | [Hue local API](https://developers.meethue.com/develop/get-started-2/) over HTTPS on port 443. Provide the bridge address, numeric `light` ID and `fingerprint` of the bridge certificate in uppercase SHA-256 form with colon-separated byte pairs. Verify the fingerprint on the trusted LAN before configuring it. Press the bridge link button, then tap **Pair**. Supports bridges offering the local v1 lights API. |
| `nanoleaf` | [Nanoleaf panels](https://support.nanoleaf.me/hc/en-us/articles/41105798500628-API-Quick-Start-Guide) with the local OpenAPI on HTTP port 16021. Enable pairing using the controller's power button, then tap **Pair**. |
| `wled` | [JSON API](https://kno.wled.ge/interfaces/json-api/) on HTTP port 80. Power and brightness apply to the controller. RGB sets the primary colour of the main segment. |
| `govee` | Enable [LAN control](https://app-h5.govee.com/user-manual/wlan-guide) on a compatible light. The [UDP protocol](https://github.com/damient/govee-toolkit/blob/main/docs/protocol/lan.md) uses ports 4001–4003. Leave port 4002 available for replies. |
| `lifx` | [LAN protocol](https://lan.developer.lifx.com/docs/changing-a-device) over UDP 56700. Set `serial` to the twelve lowercase hexadecimal digits displayed during discovery. |
| `yeelight` | Enable [LAN control](https://www.yeelight.com/download/Yeelight_Inter-Operation_Spec.pdf). Discovery uses multicast port 1982. Commands use TCP 55443. |

Pairing credentials use Electron's protected storage and remain outside the editable JSON and portable backup. Hue lights on the same bridge share a pairing. **Forget bridge** clears the local copy. Revoke the grant on the bridge itself when retiring it. Nanoleaf uses unencrypted HTTP, so the token can be visible on the LAN. Other than Hue, the supported local transports are unencrypted. Never expose the device ports to the Internet.

The Windows tests use synthetic device responses, loopback UDP and TCP, and a loopback HTTPS certificate check. They do not certify individual firmware versions or multicast delivery on a physical LAN.
