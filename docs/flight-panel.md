# Microsoft Flight Simulator panel

This optional pilot supports Microsoft Flight Simulator through the Windows x64 SimConnect client. It operates only on the user aircraft in the simulator. No automatic keyboard fallback is used.

1. Locate the native 64-bit `SimConnect.dll` in your installed [Microsoft Flight Simulator SDK](https://docs.flightsimulator.com/html/Programming_Tools/SimConnect/SimConnect_SDK.htm). Use only a trusted local SDK installation. Lastra loads native code from this file.
2. Set `LASTRA_SIMCONNECT_DLL` to the absolute DLL path for the Lastra process and restart it. Leave the variable unset to keep the integration off.
3. Start a flight with an aircraft that supports the standard simulator variables. On the deck, open **Apps → Flight simulator**. Select **Flight controls** or **Gear and lights**.

Keys display the current autopilot state, flap handle index, gear handle position and landing light state. On the ground Lastra disables simulated gear retraction. Fixed gear and missing autopilot support also disable their keys. The gear indication follows the simulator handle. Aircraft with custom systems may ignore standard simulator events. Check the simulator if Lastra cannot confirm the requested change.

The provider uses a separate utility process and the [local SimConnect connection](https://docs.flightsimulator.com/html/Programming_Tools/SimConnect/API_Reference/General/SimConnect_Open.htm). It requests a fresh sample before each [simulator event](https://docs.flightsimulator.com/html/Programming_Tools/SimConnect/API_Reference/Events_And_Data/SimConnect_TransmitClientEvent.htm) and checks the resulting state. Controls stay disabled while disconnected. Closing the panel stops the provider. The visible page checks state every 800 ms and retries an offline connection every three seconds.

## Pilot verification

The Windows fixture in `test/fixtures/simconnect.c` implements a synthetic SimConnect ABI. Build it from a Visual Studio x64 developer prompt in the project directory with an existing `out` folder.

```bat
cl /nologo /LD /GS- /Zl /Foout\flight-fixture.obj test\fixtures\simconnect.c /link /NOENTRY /NODEFAULTLIB /OUT:out\flight-fixture.dll /IMPLIB:out\flight-fixture.lib
```

The native readback test exercised all six commands with that fixture. The Electron worker ran a second gear change and readback. The renderer tests switch systems and check every disabled control while offline. A live aircraft session remains unverified.
