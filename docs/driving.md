# Driving templates and pack updates

Open **Profile templates → Sim racing**. Choose a page, check the board in either orientation and use **Next screen** to review overflow. Add one page as a copy or add the entire pack. Review your keyboard assignments before saving. Keep the game in the foreground. Remapped or unsupported bindings need to be changed in the game or on the key.

- **Sim cockpit** offers the Windows mixer, system readings and the default SimHub launch path.
- **ACC · Pit stop** follows `AC2-Win64-Shipping.exe`. Use the pit limiter, cycle the multifunction display, change lights, wipers, ABS and traction control. Hold the lights key to flash. Hold ABS or TC to decrease the setting. The crew microphone key toggles the Windows microphone group. The adjacent faders control Windows levels. Set up your voice channel separately.
- **ACC · Driver setup** is a manual page with brake balance, engine mapping, camera, timing and HUD controls. Switch pages from the deck directory. Lock the page if you want to keep it. The game keys stay bound to ACC.
- **ETS2 · Haul** follows `eurotrucks2.exe`. It includes cab and camera controls, cruise control, mirrors, route guidance, lights, wipers and screenshot.

The ACC preset uses the [community keyboard reference](https://steamcommunity.com/app/805550/discussions/0/2646361245003585459/) and the [ACC control guide](https://solox.gg/acc-keyboard-shortcuts/). The truck preset uses the primary keyboard column on page 10 of the [Euro Truck Simulator 2 manual](https://steamcdn-a.akamaihd.net/steam/apps/227300/manuals/ETS2_manual_en.pdf?t=1580390416#page=10). These pages send keyboard commands. They do not read game telemetry or confirm the resulting in-game state.

## Comparing installed copies

New copies of built-in templates record a pack ID, original page ID and version. Open the same template again to see installed copies, their versions, and the counts of added, removed and changed keys and widgets. Changes include position changes. Toggle between your page and the included version. **Add selected page as a copy** keeps your customizations on the existing page. Existing foreground matches stay with that page, so the new copy can be selected manually. Undo is available until you leave the editor. Older untagged copies stay independent.

The three simulator pages also offer **Preview app view and widgets**. Check the target executable, shortcuts, widgets and existing versions. **Install separately in Apps** adds a new versioned entry to `app-views.custom.json` immediately. It leaves the draft profile and existing views alone. It never launches a game. The Apps version includes single keyboard taps, audio faders and timers where present. Use the profile pages for alternate gestures and the crew microphone key. If the file changes between preview and install, preview again.
