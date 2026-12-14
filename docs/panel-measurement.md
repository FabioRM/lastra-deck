# XENEON EDGE measurement runs

Use the same PC, displays, DPI, orientation, Lastra version, view, layout, and active providers across runs. Keep the Windows power mode and background workload fixed. Record the comparison conditions alongside the reports, including whether the foreground target ran normally, elevated, in borderless mode, or in exclusive fullscreen. Use separate runs for each scenario.

## Emoji gestures

Run `npm run check:emoji-panel` with the XENEON EDGE connected. This opens a temporary development deck on the panel with an isolated profile. Chromium sends touch events to that window. The test substitutes a private text field for Windows input, so it cannot type into the foreground application. Wait for the temporary deck to exit before touching the panel.

The 14 December check at 2560 × 720 inserted one emoji before scrolling and one after a 140 px swipe. Cancellation, two simultaneous contacts and the swipe inserted nothing. A simulated target change blocked insertion. Holding and sliding to a skin tone inserted the third glyph. Reopening the grid showed the three selections in the first group. Repeat with real fingers and a disposable external text field to verify Windows routing, mapping and delivery.

## Observe the last finger release

During an opt-in run, `input.finalRelease` groups simultaneous touch contacts until the last finger lifts. The group count covers the deck window, including gestures that never request a key. The separate tap counters still refer to keys. The report retains aggregate outcomes without exporting positions or window identifiers.

For each group, the recorder compares a stable pointer sample from before contact with samples 100–225 ms after the final release. `settledOnPanel` means the cursor started outside the panel and remained inside it during those last samples. Check this count with single taps, long drags and two fingers. Repeat while moving the mouse, then cancel a gesture. Mouse activity seen by the renderer, incomplete observation, cancellation, focus loss and a following gesture inside the settling window are reported separately. A monitor change invalidates the run pair. A windowed test cannot establish panel placement.

These results describe observations only. An intentional mouse movement outside the deck may be invisible to the renderer. The recorder never changes the cursor position. Run the baseline with cursor return off.

### Optional cursor return

In the editor, **Return the mouse pointer after touch (experimental)** is off by default. It runs only on a visible physical XENEON EDGE in Windows deck mode, outside the measurement recorder. The main process samples the pointer every 40 ms while enabled. It considers only a stable origin on a different monitor, followed by a trusted touch and a final release on the panel. It waits 85 ms for late movement before returning. A changed foreground window, blocked session, changed displays, lost capture, timeout or mouse activity cancels the gesture. If the process cannot reserve a temporary raw mouse registration, it skips the return.

Use `npm run check:cursor-panel` with the panel and another monitor connected. This exercises the isolated preload, multiple synthetic contacts, cancellation and actual raw mouse registration. It substitutes pointer samples, mouse activity and the final move. The check never warps the desktop pointer. For a physical comparison, repeat the same gestures in normal deck mode with the option off and on. Record the foreground app, whether the cursor moved, and whether it returned after the last finger. Include an intentional mouse move during contact and another during release. Keep the option off where touch already leaves the cursor alone.

## Record a baseline

1. Close Lastra through its tray icon. Copy the measurement profile to a temporary file and start Lastra with measurement tools enabled. The copied file keeps the normal Lastra profile out of the test.

   ```powershell
   $lastraMeasurementProfile = Join-Path $env:TEMP ('lastra-panel-' + [guid]::NewGuid().ToString('N') + '.json')
   Copy-Item -LiteralPath '.\profiles\panel-measurement.json' -Destination $lastraMeasurementProfile
   npm start -- --measure-deck "--profile=$lastraMeasurementProfile"
   ```

2. Open Deck Keys and place a new, empty Notepad document in the foreground on the primary display. Confirm that the panel shows **Notepad measurement** and **Send x to Notepad**. Use a scratch document dedicated to this test.
3. From **Lastra → Settings → System → Diagnostics and deck maintenance**, choose **Panel measurement → Record idle (60 seconds)**. Within three seconds, restore the scratch document to the foreground and leave the mouse cursor at a marked reference point. Leave the mouse, keyboard, and panel untouched for the full minute. Wait at least 64 seconds from starting the run.
4. Keep the same layout and providers. Choose **Panel measurement → Record active (60 seconds)**, restore the scratch document and its cursor position within three seconds, and tap **Send x to Notepad** 30 times, once every two seconds or slightly faster. Count the physical taps independently. Leave the mouse untouched. Wait at least 64 seconds from starting the run before opening Settings again.
5. Count the `x` characters received in the scratch document and note the count with the run. Choose **Export diagnostics** from **Diagnostics and deck maintenance** and save the JSON. The `panelMeasurement` section contains the latest completed idle and active runs for the current session. Export each pair before repeating it.

## Reconcile a marker run

From the repository, give the offline checker the exported file, the number of deliberate taps and the count of received characters. Replace both numbers with the independent observations for this run.

```powershell
node scripts/reconcile-panel.cjs --file .\diagnostics.json --physical 30 --received 30
```

The checker reads only the local file. It reports aggregate counts and timings, cursor outcomes and the mean change in Electron CPU and memory. It checks each tap for exactly one request and execution because one lost tap and one duplicate can leave totals unchanged. Missing measurements stay separate from a measured zero. Exit status 1 means an invalid export or incompatible pair. Status 2 means the report contains issues. Status 0 means the supplied counts agree with the recorded evidence.

A matched count alone cannot show where the cursor moved, identify the receiving window or prove a physical touch occurred. Compare the cursor release outcomes separately. A multi-finger trial, a cancellation, a target switch or an intentional mouse movement should be reviewed outside the single-tap protocol. The checker never moves the pointer.

## Read the results

- Keep **Reduce CPU and GPU usage** fixed for each idle and active pair. The report records `setup.powerSaver` and skips comparisons if the two settings differ or either run includes a switch (`mixed`). To measure savings, export one pair with the option off and another with it on, then compare the same phase across exports.
- WebGL rows with the `/saver` suffix use a 20 fps target. Check `renderPixels` for the actual drawing buffer size in pixels and `drawMs` for elapsed time inside the scene draw call, including simulation and submission to WebGL. GPU work can continue after that call returns. Use `lateFrames` to count intervals over 1.5 times the target period, so a 51 ms interval at 20 fps only appears in the fixed-threshold list.
- Each run includes `webgl` entries for Aquarium (Eco, Balanced or High) and Deck pet (ambient or active). Each entry counts scene draws and animation callbacks and reports the interval between draws in milliseconds. Aquarium also reports the CPU time spent updating the simulation. `longFrameOffsetsMs` records intervals over 50 ms, and `reversals` lists the time and zero-based fish indices for direction changes of at least 120° between consecutive moving frames. Both use milliseconds from the start of the run. A hidden scene produces no samples. Use a compositor trace to compare draw timing with presentation.
- Compare independent physical tap and receiver counts with measured key contacts, dispatch requests, and runner executions. A tap can be missing before Chromium sees it, and a successful runner execution does not prove the target app accepted the input. Tap records distinguish absent and repeated requests or executions within Lastra. If aggregate counts disagree or could mask a missed tap and a duplicate, repeat at a slower pace and log reception for each tap independently.
- Each tap includes the largest sampled physical-pixel displacement during the first 225 ms and the displacement remaining near the end of that window. The baseline is a polling sample from at least 35 ms before the Chromium contact timestamp. Foreground transitions and movement are observations at a 20 ms sampling interval. Brief transitions can occur between samples. The report omits absolute cursor positions, window identities, app and document names, key labels, and command contents.
- `latency.outcomeMs` runs from the Chromium contact timestamp to the renderer receiving an outcome. This includes the time the finger is held down, configured delays and IPC. Read individual `input.taps[].outcomeMs` alongside `outcome` to distinguish a successful command from an ignored or cancelled contact. Missing outcomes have null latency and are excluded from the percentiles.
- The error feedback latency runs from Chromium's touch-down timestamp to a frame that presented the red X. The frame callback provides a paint opportunity estimate. Measuring display scan-out or input-to-photon latency requires a separate physical setup.
- CPU and working set are sampled about every two seconds for the Electron process tree, managed hardware monitor, and Windows media helper. The first CPU reading can be unavailable while establishing a baseline. External tools and short-lived processes such as PresentMon, PowerShell queries, and compilers are outside these working-set readings.
- `providerReads` records CPU and RAM, Windows audio, hardware monitor packets and HTTP requests, media helper snapshot requests, and the Windows Stats and PresentMon queries. `redrawFrames` counts frame opportunities in which visible DOM content changed in Deck Keys, Dashboard, Stats, or the persistent bar. These counts omit compositor-only updates and may include clocks or feedback. The resource sampling added for the measurement remains active in both phases, with the same cadence.
- `panelMeasurement.comparison` checks that idle precedes active and that recorded settings and duration match. For a comparable pair it reports active-minus-idle changes in provider reads, DOM frames, mean CPU percentage points and mean working set. A missing mean stays `null`. Check the separately recorded foreground app, power mode, and physical tap and receiver counts before interpreting the differences.

Repeat a pair before drawing conclusions. Consistent missing contacts or measured focus and pointer disturbances justify an input-handling prototype. Normal delivery paired with consistently slow visual feedback or high redraw activity suggests profiling the renderer first. For another foreground app, bind a harmless command with an observable result to that app and keep it fixed for that pair. Run fullscreen, elevated-target, and physical touch scenarios separately because each can affect the result.

## Focus and delivery checks

Run `node --test test/panel-measurement.test.js` to exercise the shortcut runner with a simulated foreground window and keyboard adapter. The fixture checks that a stable target receives the Unicode key press and release, that a zero-event result from the keyboard adapter reports an error, and that a foreground change to another window of the same app blocks delivery before any events are sent. The fixture supplies the cursor samples independently and verifies that the report records their displacement.

For the physical S01 run, record a row for each ordinary, elevated, borderless, and exclusive fullscreen target tested on the XENEON EDGE.

| App and display mode | Physical contacts | Foreground retained | Cursor displacement (px) | Commands received by target | Minimized or lost input |
| --- | --- | --- | --- | --- | --- |

Keep the app, elevation, display mode, and observable command with each exported report. Record unsupported modes as unavailable. The S01 and R01/R02 physical checks remain open.
