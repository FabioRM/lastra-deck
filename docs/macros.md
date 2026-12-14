# Conditional macros

## Studio rehearsal

Try [the example profile](../profiles/rehearsal.json) in a separate profile. **Cue rounds** asks for two short checks or three introductions and times out after 15 seconds. Each round restarts the **Take** timer. A cancelled choice leaves the timer untouched. Changing pages invalidates an outstanding choice. Stop during a delay to skip all later rounds. A timer that already started keeps counting down. Tap the key again to start a new run from the first round.

**Wide preview** and **Preview** share a single OBS Studio Mode preview binding. Match the scene name to your setup before use. Changing the preview in OBS updates both placements. Disconnection removes the confirmed state. The fader controls the Windows output device and can change the real system volume. It shows your requested level while dragging, then the latest confirmed value. Cancelling discards queued changes. If the device changes mid-drag, lift your finger and start again.

The Electron check uses only the timer key in a temporary profile. The OBS and Windows mixer checks use simulated providers, including external changes, delayed replies, cancellation and reconnection.

## Build pages and record sequences

Choose **Page builder** in the profile editor. **Preview** checks the entire proposed profile. Inspect each new page in landscape and portrait, including extra screens with **Next screen**. **Apply to draft** is a single undoable edit. Only **Save profile** changes the deck.

- **Describe a page** recognises English and Italian keywords locally. Try `meeting calendar weather CPU GPU`, `musica volume timer`, or `meteo aria orologio`. The builder combines matching catalog entries, removes duplicates and lists their providers. It does not interpret negation or execute text as a command.
- **OBS scene keys** reads the connected scene list on request. Choose individual scenes and a bus. Preview requires OBS Studio Mode. Program keys require confirmation. Keys target exact names, so reordering scenes leaves the bindings intact. Renaming a scene requires updating the key. Applying a plan rechecks the OBS connection and selected scenes.
- **Record a sequence** copies taps from the current regular page into its first free slot. Choose **Start recording**, tap the source keys and optionally insert delays of 0–10,000 ms. Stop, inspect each action, move or remove steps and preview before applying. Recording never runs the captured commands. The recorder takes a snapshot of resolved single actions and preserves their application guards. It skips nested flows, repeat gestures and press/release pairs. A new sequence always asks for confirmation at playback.

## Repeat a key while held

Hold **Volume up** or **Volume down** to repeat. Lastra starts at the profile's long-press threshold and gradually shortens the gap between taps. Release the key or move away to stop.

For a single arrow, Page Up, Page Down or Ctrl-plus/minus zoom shortcut, open the key in the desktop profile editor and choose **Hold repeat → Repeat the tap**. **Automatic** repeats volume keys and leaves navigation and zoom as single taps. **One tap only** disables repeat for the selected key. Hold repeat is available for a single unconfirmed tap with **Ignore extra presses** selected.

## Reuse a parameterized macro

Open **Profile settings → Shared macros** in the editor. Choose **New macro**, edit its JSON definition, and select **Apply to draft**. Choose **Run shared macro** as a key action, pick the macro, and fill in the arguments for that key. A change to the shared definition applies to every call when you save the profile. The key keeps its own label, confirmation, and gestures.

```json
{
  "id": "camera-scene",
  "label": "Select a camera scene",
  "parameters": [
    { "id": "scene", "type": "string" },
    { "id": "pause", "type": "integer", "default": 150 }
  ],
  "action": {
    "type": "sequence",
    "steps": [
      { "type": "delay", "ms": { "parameter": "pause" } },
      { "type": "obs-scene", "scene": { "parameter": "scene" } }
    ]
  }
}
```

A parameter accepts a `string`, `integer`, or `boolean`. Omit `default` to require an argument at every call. A reference replaces a supported action value in full. Use a reference for values such as a delay, target path, text, scene name, a condition's expected value, or a nested macro argument. Action types, condition names, target-app rules, and shortcut guards use literal values. Lastra validates the expanded actions and their confirmation and retry requirements before saving. Circular calls are rejected.

In the profile JSON, the library is `macros` and each call has the shape `{ "type": "macro", "macro": "camera-scene", "args": { "scene": "Wide shot" } }`. Duplicating a key inside the current profile keeps the call. Clipboard copies carry the expanded actions so another profile can paste them without the library.

## Calculate values with scoped variables

Open **Profile variables** in Profile settings, **Page variables** in the selected page's settings, or **Run variables** in a key's inspector. Each definition has an `id`, a `type` (`string`, `integer`, or `boolean`), and a literal or calculated `value`. Every reference names its scope. Profile variables are available across the deck. Page variables can also read profile variables. Each key gesture gets a fresh run scope with access to its page and profile. Persistent bar keys use profile and run variables. Shared actions in linked controls use profile variables so every placement keeps the same behavior. Placement labels and icons can still use their own variables.

For example, add a profile variable named `transition` with type `integer` and value `200`. In the key's **Delay in milliseconds** field, open **Expression** and enter the following JSON to add 50 milliseconds to the saved transition time.

```json
{
  "expression": {
    "op": "add",
    "args": [{ "scope": "profile", "var": "transition" }, 50]
  }
}
```

Use **Preview value** to see `250` before selecting **Apply to draft**. The inspector shows the computed value or the reason it is unavailable. Use **Use literal value** to return to the ordinary input. Expressions can supply key labels and icon names, launch arguments, shortcut chords, timeouts, the expected values in waits and conditions, and shared macro arguments. The selected action type, condition source, and shortcut guard stay literal. The saved gesture uses the computed values and the normal validation, target and confirmation checks.

Supported operators are `concat`, `to-string`, `add`, `subtract`, `multiply`, `divide`, `modulo`, `less-than`, `equal`, `not`, `and`, `or`, and `if`. Arithmetic uses safe integers and `divide` rounds toward zero. `equal` and the two result branches of `if` require matching types. `concat` takes two to twelve strings. Use `to-string` to include numbers or booleans in a label. Missing references, cycles, invalid operand types, and out-of-range results produce an error. Clipboard copies carry the calculated values as literals so they can be pasted into another profile.

## Conditions and step policies

Open **Live variables** in the editor toolbar to search current Windows audio, OBS, telemetry, and Windows media readings. The table shows the provider and the last sample time where available. Select a key or widget before opening it to preview its configured reading. The read-only inspector shares the deck's provider samples and marks stale or unavailable values.

In the profile editor, choose a key's **Type** or **Browse actions**. Add a **Sequence** to run several steps in order.

- **Wait for state** waits for the selected Windows or OBS condition. Set a timeout from 100 to 30,000 milliseconds. The default is five seconds. A timed-out step reports the condition it was waiting for.
- **If / else** runs **If matched** when a condition is true. Add **Otherwise** to run a different action when it is false. If the source cannot report its state, the action reports an error.
- **If this step fails** sets how an individual sequence step responds. It can stop the macro, continue and report the skipped error, or retry a wait or program launch up to three total attempts. A launch is only retried after it reports failure before startup.

Conditions include the foreground executable, mute state for the default speakers and the microphone group, OBS connection, program scene, recording, and streaming. A microphone group is muted when Windows confirms mute for every active input. OBS scene and output conditions use the live OBS connection.

Select a key in the editor and choose **Test key**. Select its gesture and set any required sample states. **Simulate** checks the draft, evaluates branches, and shows each step's outcome, including skipped branches and retry attempts. Delays and timeouts use a virtual clock. Simulation leaves files, apps, and devices untouched. To review a live run, use the saved key from the deck and open **Apps → Action history → Step results**.

## Follow or stop a running macro

Tap the key's running indicator to see the current step, repeat iteration and retry attempt. Select **Stop macro** to end an active local delay or state wait and skip later steps. While a choice is open, select **Cancel** to stop the macro. Lastra also drops a queued press of the same key.

An operation already underway can still finish. Its actual result remains in **Step results**. If it was the final step, the macro reports its outcome. A stopped macro shows completed, stopped and skipped steps separately.

## Repeat a block of steps

Choose **Bounded repeat** and add the steps to run in each iteration. Set a maximum of 1 to 10 iterations and a timeout. **Fixed count** runs each iteration. **While condition matches** checks the selected Windows or OBS value before starting each iteration and finishes early when it differs from the expected value. The editor checks the limit of 100 step attempts per repeat, including retries.

The key badge shows the current iteration. Open the badge and tap **Stop repeat** to end the run and clear its queued press. The deck also ends the run when the page, view, target window, or Windows session changes. The editor simulator and **Action history** show which iteration reached each step.

## Choose the next action on the deck

Choose **Ask for a choice** in the editor. Enter the prompt, set a timeout, and define two to six buttons with an action for each one. The chosen action runs before the macro moves to the next step. A choice can contain a sequence of steps. To test a draft, select a sample answer in **Test key** and run **Simulate**.

The deck keeps keyboard focus in the target app while the prompt is open. **Cancel**, a timeout, or a change of foreground window, deck view, page, or Windows session ends the macro before it can continue. Action history identifies the selected branch and the branches it skipped.

### Collect and reuse a reply

In **Ask for a choice**, **Prompt mode** offers a branch, a single label, several labels or a touch keyboard. For label prompts, enter two to six different options on separate lines. Enter a result name such as `answer`. In a later **Type text** step, select **Text source → Step result** and enter the same name. An action branch can also save its chosen label. **Wait for state** can save the matched state. Limit the target apps of a typing step to the intended destination.

Names are case-sensitive and use up to 32 ASCII letters, digits or underscores, starting with a letter. The keyboard accepts one line up to 120 characters and keeps focus in the target application. A multiple selection is joined in profile order with a comma and space. Results live only for this run. They cannot substitute into commands, paths or launch arguments. A missing result stops playback. A prompt is visible to anyone looking at the deck, so avoid entering secrets.

The simulator accepts a text sample or option IDs (1-based strings, an array for multiple selections). Leave it empty to test the timeout. The trace reports the character count in simulated text effects and omits the reply itself.

### Run independent steps together

Choose **Sequence → Run steps → In parallel** for two to six independent operations. Combine delays, state waits, different timers, one sound and one OBS scene. Give parallel waits different result names. The running indicator shows each branch separately. All branches settle before the following step starts, including when a sibling fails. The usual stop, continue and retry settings apply to each branch. Stop cancels pending waits and skips subsequent steps. A command already sent can finish. The simulator advances to the earliest pending deadline, so concurrent delays of 300 and 500 ms take 500 ms.

## Fade volume and see playback peaks

In a key or a sequence select **Audio → Fade endpoint** to set the current output or preferred microphone level over 100 to 30000 ms. **Fade app** lists running apps with stable mixer identities and matching session levels. Start the intended app first. Pick a target percentage. A fade changes volume and leaves mute alone. The Windows readback must match every change, including the final level. Moving the same control, changing the endpoint or changing the set of app sessions stops the fade. A stopped fade leaves the last level in place. Simulation uses the requested duration without touching a device.

On **Dashboard → Now Playing** tap **Waveform** to display the last 32 peak readings from the playing application. This switch starts off each time Lastra opens. Windows has to expose both an identifiable media source and an active audio session. The graph stays empty if Lastra cannot match them. For browsers, simultaneous tabs share an application meter. The deck samples less often in power saving mode and stops when paused, hidden or in game power saving mode.

## Run a random action

Choose **Random action** in the editor and add 2 to 10 options. Each press runs one option picked at random. Turn on **Never run the same option twice in a row** to exclude the previous pick. Lastra remembers the last pick for each random action until it restarts.

The picked action runs with its own target checks, and a shortcut that asks for confirmation makes the key ask before any option runs. The result reads **Ran option 2 of 3**, and **Action history** lists the picked option and the ones it skipped. An option can be a sequence, a condition, or another random action, up to three levels deep.

In JSON, set `type` to `random`, give it a stable `id`, and list the actions in `pool`. Add `"avoidRepeat": true` to exclude the previous pick. An offline gesture simulation accepts a `seed` from 0 to 4294967295 and then makes the same picks every time, so a saved fixture replays one known option. Without a seed the simulation picks as the deck does.
