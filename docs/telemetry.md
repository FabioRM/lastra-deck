# Lastra telemetry

The Deck side panel shows current CPU load, RAM usage, and GPU load as percentages. **N/A** indicates an unavailable reading. Each reading has an icon. When a sensor reports them, the CPU and GPU temperatures sit at the right end of the label row, across from the label, so a three-digit temperature never moves the label; without a second reading the icon and label stay centred. Gauges, large numbers and the reading beside the label change colour with their level: green when normal, amber from 60% load or 70 °C and red from 85% load or 85 °C. A stale reading turns grey.

In **Lastra → Settings → Display → Telemetry**, choose **Number** or **Gauge** for each reading and, for CPU and GPU, the **Main reading**. **Load** keeps the percentage in the gauge and the temperature beside the label; **Temperature** swaps them, so the gauge fills from 0 to 100 °C and the load sits beside the label. Add a **System metric** graph widget for load, memory, or temperature history. [Widget guide](widgets.md)

## App time and break reminders

Open **Stats → Session → App time and break reminders**. Both features start off and are independent. In view-only mode the controls are unavailable.

- Enable app time to count foreground time while the panel is connected. Only executable names and daily totals are kept locally in `usage-history.json`. Games are the names in Display → Clock and idle, excluding entries prefixed with !. This works even when automatic power saving is off. Locked and suspended time, the desktop shell and gaps over five seconds are excluded. Time with an idle PC and an app in front still counts toward app time.
- Tap Today, 7 days or 30 days to read the latest totals. Times use hours, minutes and seconds. A minute of unsaved time can be lost if Lastra stops unexpectedly. Disabling collection preserves previous totals. Tap Clear app time twice to remove all periods.
- Enable the 20-minute eye break, 45-minute water reminder or hourly standing reminder separately. Only active time counts. After one minute without input the counter pauses. Reminders use a quiet eight-second message on the panel, reset at local midnight and start fresh when Lastra starts. These reminders do not require app history.
- Prompts are skipped during gaming activity, detected fullscreen use, listed games, focus or view-only mode and recognized calls. Meeting detection is approximate. It checks foreground client names and, only when a reminder is due, active meeting or browser audio sessions. It can miss a silent call in a background app and suppress a prompt during ordinary browser playback.

## Retained Stats history

Choose **Lastra → Settings → Stats → History and refresh options → Local Stats history** and select **1 hour** or **24 hours**. The feature starts off. Open **Stats → Overview** and use **History** to change the chart window. The long charts show averages of CPU, RAM, GPU load, and available temperatures. The headline readings show the latest provider values. Per-device charts cover the latest minute.

Lastra saves one-minute aggregates in `%APPDATA%\Lastra\telemetry-history.json`, up to 512 KiB. It reduces long charts to at most 60 points and leaves gaps for missing samples. Existing measurements are available on the next startup while history is enabled. **Off** stops collection and hides the longer ranges. Delete the history file while Lastra is closed to clear the saved measurements.

Lastra keeps up to 15 minutes of readings in memory. Gaps in a chart show when readings were unavailable. History starts again when Lastra restarts.

Lastra marks system readings as stale after 3 seconds. The stale threshold for LibreHardwareMonitor depends on the configured sampling interval. The last value stays visible with a stale indicator. If the managed process stops sending recent readings, Lastra can use the local HTTP server you already configured.

## Stats

Use the view switch to cycle **Deck Keys → Dashboard → Stats**. The header shows a clock and short date beside the group tabs. **Device** and the reading arrows appear in the same row as **Layout** when available. Swipe that row horizontally on a narrow display. In portrait the tabs wrap beside the clock. Comparable charts share a scale and show the latest minute of samples. Cards show the measurement unit and source. A **Cached** card retains the last measured value and opens the original sample time when you select its label. An unavailable sensor shows **N/A**.

**CPU temperature** remains visible in **Processor** and the default **Overview** when the sensor is unavailable. Turn on **Show unavailable** to see other missing readings and the reason the source could not supply them. Readings explicitly placed in the Overview keep their positions when a sensor goes offline.

The desktop Stats settings list groups unavailable readings at the end in a different color. They can be selected and arranged like any other reading.

Key readouts and metric widgets mark retained values as **Cached** with the original update time. On keys, the full update time is in the tooltip and accessible description. Dashboard and media widgets show the update time beside a live or cached track. Cached playback time stays at the last verified position.

Use `npm start -- --preview=stats.png --verify-stats-layout` to check the header and readings with two GPUs, two monitors, and two volumes. The check runs with the default settings and with 125% text and high contrast. Add `--preview-portrait` to repeat the check at 720 × 2560. Use `--profile=<path>` to include that profile's persistent bar in the check.

Windows provides CPU load, RAM, display refresh rate, local fixed volume space and activity, and configured memory speed. LibreHardwareMonitor supplies supported CPU and GPU temperatures, clocks and power, GPU memory use, memory timings, disk temperatures, and fan speeds. Availability depends on the hardware and driver access.

On Intel PCs with Intel Dynamic Tuning, which most recent Intel laptops include, Lastra reads the CPU package temperature, the IA cores and each P-core and E-core cluster from the Intel Innovation Platform Framework (IPF) whenever LibreHardwareMonitor reports no CPU temperature, for example without the PawnIO driver or administrator rights. IPF needs neither, and Lastra never asks for elevation. These readings appear in **Processor** with the source **Intel IPF**, and the side panel and widgets show the CPU temperature from it. The first reading arrives about half a minute after Lastra starts. When LibreHardwareMonitor does report a CPU temperature, Lastra uses it and does not start IPF. [Intel IPF client](https://github.com/intel/ipf)

### App frame performance

Open **Lastra → Settings → Stats** on the desktop to choose up to seven Overview readings. Search by metric, device, source, or unit. Clear the selection to build a new set, or select **Use default readings** and save to restore the original overview. A saved reading keeps its place and shows **N/A** while its sensor is unavailable.

Use **Chart series** on an Overview card to add up to three readings to the same graph. For example, select **CPU Core Max** as the card and add package or core power in W, core clock in MHz, temperature in °C, voltage in V, or current in A when LibreHardwareMonitor exposes those readings. The picker prioritizes sensors from the same device. Each unit has its own scale and all lines share the time axis. Readings without matching retained history show the latest minute within a longer time window. Unavailable readings stay selectable and remain in the legend. Use **Cards** or **Chart view** to see the graph.

Under **Overview layout**, drag cards or use the arrow buttons to reorder them. **Widen** gives a card two columns in Cards and Chart view. **Narrow** returns it to one column. Save to apply the layout. A dense custom layout can scroll, and card order carries over to Readings view.

Choose a line, filled area, step, bar, or point chart in the same settings. Bars and points plot observed samples individually and leave gaps when readings are missing. Save a default layout there or switch layouts with **Layout** on the deck for the current session. **Cards** balances values and charts, **Chart view** expands the histories, and **Readings view** displays the current values in rows. The **Power** group keeps CPU and GPU utilization and watts in separate charts. [Battery and power](power.md)

In **Stats → Storage**, choose a volume to see its capacity, free space, active time, read and write rates, and drive temperature. Lastra associates a temperature with a volume when Windows maps a basic partition to one direct disk and the supported managed LibreHardwareMonitor sensor reports the same disk number and model. A volume with an ambiguous or unavailable association shows **N/A** for temperature. Individual physical sensors remain available in Storage, including readings from the HTTP source when it exposes them. [Windows partition metadata](https://learn.microsoft.com/en-us/windows-hardware/drivers/storage/msft-partition) · [Supported LibreHardwareMonitor build](https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/tag/v0.9.6)

Open **Stats → Processes** to rank up to twelve Windows processes by CPU, private working set, or GPU engine use. CPU is shown as a share of the total capacity across logical processors. GPU is the busiest engine for that process and needs two samples from a supported Windows driver. The table includes the process ID so you can identify an entry in Task Manager. Lastra samples while the panel is open and keeps the readings in memory. [Windows performance counters](https://learn.microsoft.com/en-us/windows/win32/wmisdk/wmi-tasks--performance-monitoring) · [GPU use in Task Manager](https://devblogs.microsoft.com/directx/gpus-in-the-task-manager/)

Download the x64 **PresentMon Console Application** 2.6 or later from the official releases and set `LASTRA_PRESENTMON_EXE` to the full path of its executable in the environment used to start Lastra. Open Stats with a rendering app in the foreground. PresentMon samples that process in three-second windows while Stats is visible. FPS and frame times describe frames presented by the busiest swap chain of the foreground process. Windows requires permission to create an ETW session, typically membership in **Performance Log Users**. The view displays the capture error if permission is missing. [PresentMon releases](https://github.com/GameTechDev/PresentMon/releases)

## Energy history

With **Local Stats history** set to **1 hour** or **24 hours**, open **Stats → Session → Energy history**. The totals cover the last 60 complete minutes and, when retained, the last 24 hours through the latest complete minute. Type an optional price per kWh for a cost in the same currency. The price stays in the current window.

**Whole PC (PSU input)** requires one explicit power supply input reading in watts, for example from a configured LibreHardwareMonitor HTTP source. Rail and output power readings do not qualify. **CPU package + GPU** includes only the measured CPU package and selected graphics device. These scopes overlap. Never add the totals together.

Lastra integrates consecutive readings by elapsed time, splitting intervals across minute boundaries. Sensor changes, stale readings, gaps and restarts suspend integration. **Missing** reports the uncovered time. The cost applies only to covered intervals. With no suitable readings the panel shows a waiting message. The existing local telemetry file retains numeric minute totals without device names. Disabling history stops integration.

## Diagnostic sessions

With PresentMon enabled, compare the slowest frame with the 95th and 99th percentile frame times in the monitored app. The 1% low frame rate is 1,000 divided by the mean duration in milliseconds of the slowest 1% of frames in the sampling window. A single slow frame can affect the minimum more than the 1% low.

Open **Stats → Session** to start a local recording. Leave Stats open while measuring. Stop the session or leave Stats to finish. Lastra keeps up to one hour or 3,600 samples in memory, whichever comes first. The summary shows the minimum, mean, maximum and count of fresh readings for each metric. Export the CSV before clearing the session, starting a new test or quitting Lastra.

Each row represents about one second, with a UTC timestamp and available load, temperature, power and frame measurements. Empty cells indicate missing, cached or repeated readings. The frame segment number changes when monitoring switches targets. The export excludes app names, window titles and paths. Frame statistics summarize sampling windows and the CSV does not contain individual frames.

## Widget calculations

In the widget editor, select **System metric** and choose a built-in reading or a specific sensor. **Display** offers four summaries in addition to the live value, gauge and graph.

| Display | Result |
| --- | --- |
| Average | Arithmetic mean of readings in the latest 30 seconds |
| Peak | Highest reading in that window |
| Minimum | Lowest reading in that window |
| Mean change | Latest 30-second average minus the preceding 30-second average |

Each window ends on an observation, with the shared boundary counted in the earlier window. A change from 40% to 55% displays as 15 percentage points (pp). Temperatures stay in °C and device sensors keep their own units. Missing samples, stale inputs and gaps that exceed the sensor freshness window produce `N/A`. The widget needs enough history for the entire calculation. It subscribes to the same readings as a live tile.

On 14 December 2026 a controlled XENEON EDGE run with four CPU widgets and a seeded history delivered ten test samples in 10.064 seconds. The [panel diagnostic](panel-measurement.md) counted ten dashboard frames with DOM changes. All four values cleared when the final sample was deliberately stale. These counts describe the test feed and renderer. Actual sampling intervals depend on the provider.

## Optional Windows sensor sources

In **Settings → Stats → Optional sensor sources**, choose one preferred source and select **Apply**. Both the shared-memory reader and peripheral monitoring are off initially. **Refresh status** reports missing, inaccessible, invalid or stale data separately. Reader processes stop on session lock, suspend or deck disconnection. Lastra never starts the vendor application.

- In [AIDA64 external applications](https://www.aida64.com/user-manual/hardware-monitoring/external-applications), enable shared memory. Lastra uses CPU package temperature (or the CPU reading) and the first GPU temperature. The source supplies Celsius. This interface has no per-reading timestamp, so Lastra reports when it read the mapping.
- In HWiNFO enable shared memory for the sensors. The [SM2 layout](https://github.com/AanFadhil/qt-PC-stats-monitor/blob/master/hwisenssm2.h) exposes sensor and reading strides. Lastra checks them, reads supported CPU and GPU temperatures and GPU core load, and discards a snapshot when the poll timestamp stops advancing for 15 seconds. HWiNFO limits [non-Pro shared-memory sessions](https://www.hwinfo.com/licenses/) to 12 hours. Lastra does not extend or restart a vendor session.

Existing CPU temperature, GPU temperature and GPU load metric widgets keep their settings. Each matching metric shows its provider, while missing values use the normal hardware pipeline. Explicit device-specific sensor IDs remain tied to their device. A source change resets pending threshold comparisons.

The monitoring workspace combines Stats and the watchlist with [service health and the alert inbox](service-health.md#alert-inbox). Use the Docker view for Compose and individual container readings. PresentMon supplies frame rates and frame times when supported. Readings unavailable on this machine remain marked as such.

## Peripheral batteries

Enable **Peripheral batteries** in the same section and open **Apps → Power**. Every two minutes Lastra reads Windows properties for connected device containers, including [battery life](https://learn.microsoft.com/en-us/windows/win32/properties/props-system-devices-batterylife), [charging state](https://learn.microsoft.com/en-us/windows/win32/properties/props-system-devices-chargingstate) and [Bluetooth battery percentages](https://stackoverflow.com/questions/71736070/how-can-i-get-the-bluetooth-device-battery-percentage-using-powershell-on-windows). Accessory, headset and earbud case readings depend on the driver publishing them. Identically named devices can share a row. Lastra does not pair devices or initiate a radio scan. Missing devices fade to a timestamped cached reading for up to 24 hours within the current monitoring session.

To alert on the lowest fresh peripheral charge, include a rule such as the following in the threshold list. The next fresh sample must confirm the low reading. Cached devices are excluded.

```json
{ "id": "accessories", "name": "Low accessory battery", "metric": "peripheralBattery", "direction": "below", "limit": 20, "holdSeconds": 60 }
```

## Hardware thresholds

Open **Apps → Hardware thresholds** and select **Edit thresholds** to configure sustained alerts. Lastra shows whether each rule is in range, confirming a violation, alerting, or missing a fresh reading. The configuration is stored as `hardware-thresholds.json` in Lastra's application data folder and reloads on save.

```json
{
  "version": 1,
  "rules": [
    { "id": "hot-gpu", "name": "High GPU temperature", "metric": "gpuTemp", "direction": "above", "limit": 85, "holdSeconds": 20 },
    { "id": "gpu-drift", "name": "Sustained GPU load increase", "metric": "gpu", "direction": "above", "limit": 20, "baselineSeconds": 300, "holdSeconds": 900, "cooldownSeconds": 1800 }
  ]
}
```

Use `cpu`, `ram`, or `gpu` for percentages from 0 to 100, or `cpuTemp` and `gpuTemp` for degrees Celsius. `above` and `below` include the limit. A rule must stay outside its range for the configured hold time, which defaults to 15 seconds. Repeated cached readings, missing sensors, and gaps cannot sustain a pending alert. The alert inbox groups repeated episodes and shows recovery after a fresh reading returns to range. [Alert inbox](service-health.md#alert-inbox)

Set `baselineSeconds` to 10–3,600 to measure a positive distance from the sensor's recent mean. Omit it or use zero for an absolute limit. In the example the GPU load must remain at least 20 percentage points above its five-minute mean for 15 minutes. Lastra learns the mean from earlier samples, freezes it during an excursion and starts learning again after missing data, a stale interval or a provider change. A temperature rule uses a difference in °C.

The rule that fires sets the minimum interval before another alert on the same metric. `cooldownSeconds` accepts 1–86,400 seconds and defaults to 60. A second rule can fire when the interval expires if its condition still holds. Recovery is immediate on a fresh in-range reading. Editing these fields is also supported in monitoring drafts.
