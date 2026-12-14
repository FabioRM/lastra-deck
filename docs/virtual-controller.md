# Virtual controller pilot

This optional Windows x64 pilot uses a dedicated vJoy device. Lastra does not install a driver or change existing assignments. Leave the environment variables unset for the default disconnected state. Use only a trusted local copy of the interface DLL matching the installed driver. The adapter uses the [vJoy interface definitions](https://github.com/shauleiz/vJoy/blob/master/SDK/inc/vjoyinterface.h).

Set three variables for the Lastra process before starting it.

| Variable | Example | Meaning |
| --- | --- | --- |
| LASTRA_VJOY_DLL | D:\SDK\x64\vJoyInterface.dll | Full path to the matching 64-bit interface |
| LASTRA_VJOY_GAME | FlightSimulator.exe | Foreground simulator executable name |
| LASTRA_VJOY_MAPPING | 1,5,X,10 | Device 1–16, button 1–128, axis X/Y/Z/RX/RY/RZ and centre dead zone 0–30 percent |

Open **Apps → Virtual controller** with the chosen simulator in the foreground. Choose **Connect** and check the range. Assign the virtual button and axis in the simulator. The pilot supports a spring-centred control such as steering. A throttle that needs to remain in position is unsuitable. The meter shows the requested input before calibration. Lastra maps the remaining travel outside the dead zone to the full range reported by the device.

A session requires a free device with the requested controls. The view handles two contacts independently. Pointer cancellation and lost capture release individual controls. Hiding the view, losing the foreground simulator or missing updates ends the session. A separate process requests neutral and releases ownership on exit. Reconnect manually after a loss. If the driver freezes, the device disappears or the process is killed, neutral output cannot be guaranteed. Verify the readings before resuming the simulation.

## Verification

The native fixture in `test/fixtures/vjoy.c` exercises the x64 ABI without registering a driver. The Electron fixture uses simultaneous simulated contacts and verifies independent cancellation. For a live trial, compare the centre, extremes and jitter in Windows and the simulator at 0 and 10 percent dead zone. Record the Windows build, driver and simulator versions and check loss of focus, view changes and device disconnection while the button and axis are both active. The real-device trial remains open.
