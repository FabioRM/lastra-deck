# Automatic activities and event actions

These optional Windows rules run on the physical deck. Save `activity-rules.json` beside `profile.json` and restart Lastra. They are off when the file is absent. Delete a row to remove that rule. A malformed file disables the whole set and writes a warning to the log. The separate OBS switch in Settings still works without this file.

```json
{
  "version": 1,
  "contexts": [
    { "kind": "game", "app": "samplegame.exe", "audioPreset": "gaming" },
    { "kind": "call", "app": "ms-teams.exe", "title": "In a call" },
    { "kind": "calendar", "title": "Daily review", "minutesBefore": 5, "activity": "meeting" },
    { "kind": "stream", "activity": "streaming" }
  ],
  "triggers": [
    { "event": "login", "activity": "main", "key": "bar:welcome" },
    { "event": "timer", "match": "tea", "activity": "work", "key": "bar:chime" },
    { "event": "scene", "match": "Break", "activity": "streaming", "key": "bar:music" }
  ]
}
```

Replace the example executable, titles, IDs and key names with your own. Use up to 24 rules in each section. Activities and preset names are `main`, `work`, `gaming`, `meeting` and `streaming`.

## When the profile changes

* Game and call rules check open Windows app windows every five seconds. Match the executable name exactly, ignoring case. Calls also need a distinctive part of the call window title in the language of your app. This detects a window, so test the match before adding a preset. It cannot infer microphone or call status.
* Calendar uses the next timed event from the local calendar selected for Dashboard. It checks every 15 seconds. Match the event title exactly, including case. The window starts 0 to 60 minutes before the event (default 5), ends at its scheduled end, and never opens a meeting link. All-day events are excluded.
* A stream rule uses confirmed OBS live status and takes precedence over the simple OBS switch. Reconnection alone does not count as a new stream.

Deck Keys shows the reason for an automatic selection. The most recent new context wins. After it ends, Lastra waits 1.5 seconds and returns to a still active context or the original profile. Changing activity by hand or locking the page cancels that return. A context that begins while locked must end and start again.

An optional `audioPreset` applies saved endpoint levels on entry. Lastra checks device identity and verifies each write. Leaving the context restores the activity only. A volume change stays in effect unless another preset is applied. Test with low levels first.

## Game sessions

Add `"recapMinutes": 5` to a game rule to start collecting recaps for that executable. Set the minimum to 1–240 whole minutes. Leave the field out to keep automatic profile switching without session tracking. The local window check starts a session when it sees one matching process and ends it when its windows close or become ambiguous. A locked session, suspended PC or disconnected deck ends collection. Keep the game open for at least the selected minimum to save a recap.

Open **Stats → Session → Game sessions**. The newest cards show duration, average FPS, 1% low FPS and peak CPU and GPU temperatures. Each card compares with the previous saved session for the same executable. A dash means no valid sample. The history in `game-sessions.json` holds up to ten sessions per executable and 240 in all. **Clear game history** asks twice and keeps exported CSV files.

Configure `LASTRA_PRESENTMON_EXE` as for Stats to collect frame times. This option adds CPU work during a tracked session. Lastra samples three-second windows at the five-second game check, sharing an in-flight capture with Stats for the same process. Only the busiest swap chain in each sample counts. Average FPS uses the total sampled frame count divided by the summed frame times. The 1% low uses the mean duration of the slowest 1% of sampled frames, with a histogram resolution of 0.1 ms. The figures describe the sampled intervals and may miss stalls in between.

Use **Record frame times** during a tracked game to save subsequent samples in a new CSV. The file contains the sample start in Unix milliseconds, a sequence number and milliseconds between presents. It continues when you leave Stats until you stop it, the session ends or one million rows are reached. **Open CSV folder** opens the local `Frame times` directory. Only frame samples completed during the recording are saved.

## Event actions

Use a saved sound or media key on the persistent bar of the named activity. Only its tap runs. Confirmation, paired release and queued actions are excluded. The action is checked again on the current deck and recorded in Action history. Events are skipped during page lock, view-only mode, desktop reveal and focus screen. They never replay on unlock.

* **login** runs once at Windows sign-in on the first deck load. Enable **Start with Windows** in Settings. If enabled before this feature, turn it off and back on once to add the sign-in marker. Ordinary launches do not fire this trigger.
* **timer** matches the timer ID when it finishes.
* **scene** matches the OBS program scene name on a confirmed change. Preview, initial connection and reconnect are ignored.
