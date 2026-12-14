# Race telemetry beside pit controls

Choose **Race telemetry** in the widget picker. The 2×1 widget fits in a pair of free cells on a manual page or in the persistent bar beside the racing template. Choose all readings, gear and RPM, delta and fuel, or flags. The editor uses sample data. Multiple visible widgets share a single subscription.

## Optional Windows sender

Use the SimHub plugin SDK on the same PC. The adapter implements the [SimHub data plugin interface](https://github.com/mnapoleon/AffinitySimHub/blob/main/simhub-plugin-development-guide.md). Check [the game data fields](https://github.com/giantorth/AZOM/blob/main/docs/simhub.md) against the installed SDK and simulator before using the readings. The source assumes fuel in litres and delta to session best in seconds.

1. From the project root, run `./extensions/lastra-simhub/build.ps1 -SimHub 'C:\Program Files (x86)\SimHub'` in PowerShell, adjusting the installation folder. This requires the .NET Framework compiler and the installed SimHub assemblies. The script only builds the DLL.
2. With SimHub closed, place `out/LastraTelemetry.dll` beside its plugin assemblies. Enable **Lastra telemetry** in SimHub and open a supported game. To stop sending, disable the plugin.
3. Display the widget in Lastra. The receiver binds UDP **127.0.0.1:58961** while visible. Hide the last widget and it closes. The adapter never accepts commands. Another process on the PC could supply false readings.

The UTF-8 JSON datagram contains version 1, a 32-character hexadecimal session ID, a monotonic sequence, UTC milliseconds and a running flag. Active frames include gear, RPM, nullable fuel and delta, and a list of flag colours. The receiver drops invalid, late and duplicate packets. It clears stale readings after 1.2 seconds at the next poll. Polling is capped at ten reads per second, four with power saving and two without live data. The C# sender samples at most once per 66 ms while running.

## Choosing the display

Use [Dash Studio](https://github.com/SHWotever/SimHub/wiki/Dash-Studio) alongside the deck for an existing dashboard with its own gauges and formatting. That needs a separate display region and a focus check when touching Lastra. The native widget keeps pit controls on the same surface and transmits only a few values. [Screen MMF](https://www.simhubdash.com/download-2/) shares rendered frames with compatible applications. Lastra does not capture those frames or infer telemetry from pixels.

## Reproduce the local timing test

```powershell
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe /reference:System.Web.Extensions.dll /out:out\simhub-fixture.exe test\fixtures\simhub.cs extensions\lastra-simhub\LastraTelemetry.cs
$env:LASTRA_SIMHUB_FIXTURE = '1'
node --test test/simhub.test.js
```

With a synthetic game source, the Windows sender produced **9.51 distinct readings/s** at the receiver's 100 ms polling interval over 3.156 seconds. The first fresh sample arrived **101 ms** after the simulated restart following a 1.5 second pause. This measures the local receiver. A real game, SimHub SDK build, dashboard comparison and physical panel timing remain to be tested.
