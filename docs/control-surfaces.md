# External controls

In Settings → External controls, choose **Scan MIDI devices**. On Windows this lists WinMM input and output names without opening a device. The result also includes microphone IDs, available keys on the current page and persistent bar, and a sample mapping. Copy the relevant names and IDs into **Edit mappings**. Save `control-surfaces.json`, refresh and review each mapping before enabling the device. Nothing starts automatically. Release one device to allow another program to use it. Enabling it again reopens its ports. A mapping change takes effect after a refresh and a new review.

An example with two independent devices follows. Replace the MIDI port names and key IDs with your own. The first device needs a USB MIDI deck, macropad or controller with note or CC buttons. The second connects to a local OSC mixer. Delete any unneeded entries.

```json
{
  "version": 1,
  "devices": [
    {
      "kind": "midi", "name": "Studio", "input": "USB MIDI", "output": "USB MIDI", "channel": 1,
      "fader": 7,
      "bindings": [
        { "type": "note", "number": 36, "mode": "tap", "key": "bar:mute", "shift": "marker", "led": "speaker-muted" },
        { "type": "note", "number": 37, "mode": "modifier" },
        { "type": "note", "number": 38, "mode": "tap", "key": "vr-reset" },
        { "type": "cc", "number": 64, "mode": "talk", "microphone": "replace-with-input-id" },
        { "type": "cc", "number": 9, "mode": "turn", "up": "up", "down": "down", "fineUp": "fine-up", "fineDown": "fine-down" }
      ]
    },
    {
      "kind": "osc", "name": "DAW", "port": 9000, "listen": 9001,
      "address": "/track/1/volume", "feedback": "/feedback/1/volume"
    }
  ]
}
```

## MIDI

A unique input name is required. Omit the output for input-only hardware and remove the LED and fader settings. Channels run from 1 to 16. Note, CC and fader numbers run from 0 to 127. Use one binding per control. Bind an encoder press as a separate button. Use relative two’s-complement turns, with values 1–63 for up and 65–127 for down. One event triggers one turn. Turns are rate limited and dropped during a running action. A held modifier selects the alternate or fine key.

Notes with velocity zero and Note Off release buttons. A pedal or switch using CC engages at 64 or above. Tap commands use the current page or the persistent bar and the same validation as the touchscreen. Keys needing confirmation or release actions cannot run. A talk binding requires an initially muted capture device. Releasing it, losing the helper or reaching the push-to-talk time limit requests mute through the existing guarded microphone service.

Optional note LEDs reflect `speaker-muted`, `microphones-muted`, `obs-connected`, `obs-recording` or `obs-streaming`. Lastra sends velocity 127 or 0 on state changes. Use separate input and feedback routes to avoid controller loopback. This implementation targets MIDI hardware with buttons, LEDs and encoders. Proprietary USB displays, image transfer and generic HID keyboards are outside the MIDI adapter.

## Faders

In Apps → External controls, move the slider to send one 7-bit CC value or an OSC float between 0 and 1. Configure the mixer to send the same CC back to the selected input or to send one OSC float to the configured feedback address and listening port. Both OSC ports use IPv4 loopback only. OSC feedback cannot trigger a key. Any local process able to send to that UDP port can update the displayed value.

The number is the last received value. Incoming updates never send a command. The UI releases its polling timer when hidden. Switches, the microphone lease and LED feedback continue while the device is enabled. Locking Windows, switching activities, entering view-only mode or quitting releases the devices. Enable them again after unlocking.

The native adapter uses [WinMM MIDI input](https://learn.microsoft.com/en-us/windows/win32/api/mmeapi/nf-mmeapi-midiinopen) and [short output messages](https://learn.microsoft.com/en-us/windows/win32/api/mmeapi/nf-mmeapi-midioutshortmsg).
