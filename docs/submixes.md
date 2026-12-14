# Monitor and stream mixes

## Voicemeeter

On Windows x64, start the installed mixer and open **Apps → Voicemeeter → Connect**. The local adapter uses the [Voicemeeter Remote API](https://download.vb-audio.com/Download_CABLE/VoicemeeterRemoteAPI.pdf) in the vendor's standard Program Files installation. It never starts the mixer, installs a driver or accepts a DLL path from a profile. No connection is made until you tap Connect. Leaving the view logs out.

Lastra labels hardware output **A1** as the monitor mix and virtual output **B1** as the stream mix. Check that your headphones and streaming software use those outputs. These labels describe the intended setup. Lastra cannot infer which output your encoder captures.

- Change either master by 1 dB at a time between −60 and +12 dB. The meter shows the reported fader level.
- Confirm a mute or unmute on the named destination. It leaves the other master unchanged.
- Choose an input by its position, numbered from 1, to send it to or remove it from that destination. Confirm the input, destination and desired state.
- Potato also exposes the individual gain layer for each input and destination. Use the corresponding bus layer configuration in Voicemeeter. Standard and Banana show only controls available for those editions.

The view samples the mixer every 600 ms, checks for changed settings before a write and checks again after confirmation. A change elsewhere in the mixer invalidates an old selection. Missing readback produces a warning. Verify the mixer before trying again.

## Wave Link assessment

[Wave Link 2 outputs](https://help.elgato.com/hc/en-us/articles/360045139191-Wave-Link-2-Outputs) and the [Stream Deck plugin](https://help.elgato.com/hc/en-us/articles/10521603097741-Wave-Link-2-Stream-Deck-Plugin-Overview) have their own mix and monitoring model. A dedicated adapter would need to discover the configured mixes and track each channel assignment. Treating a Windows playback session as a Wave Link channel would give the wrong destination. This implementation supports Voicemeeter only.

## Test coverage

The automated tests use simulated editions and external operator changes. The native fixture can be built in a Visual Studio x64 developer prompt with the command below. It contains no mixer software and opens no devices.

```powershell
cl.exe /nologo /LD /GS- /Zl /Foout\submix-fixture.obj test\fixtures\voicemeeter.c /link /NOENTRY /NODEFAULTLIB /OUT:out\submix-fixture.dll /IMPLIB:out\submix-fixture.lib
```

Pass the fixture library to the exported remoteApi function in a test process. The fixture emulates Banana, with B1 initially at −12 dB and input 3 routed to B1. The native binding was checked with this fixture. A live routing test with the installed mixer and encoder remains hardware-dependent.
