# Resolve timecode

On Windows, the Creative tools view can read timeline position from DaVinci Resolve. The Python bridge is off by default. It requires a working local scripting interface and a compatible 64-bit Python 3 interpreter. The adapter ships in the application and uses Blackmagic's installed scripting module. No Python packages need to be installed.

1. Check that the installed edition supports scripting and that Resolve permits local scripts. Leave network scripting off.
2. Start Lastra with the environment variable `LASTRA_RESOLVE_PYTHON` pointing to the absolute path of a trusted python.exe. In PowerShell, for example, set `$env:LASTRA_RESOLVE_PYTHON = 'C:\Python314\python.exe'` before starting Lastra.
3. Open an existing timeline on the Cut, Edit, Color, Fairlight or Deliver page. With Resolve in focus, open **Apps → Creative tools**. A compatible timecode appears beside the title. To see it on the jog dial too, enable a tool by assigning the matching pair of hotkeys in the [creative tool mappings](../extensions/lastra-premiere/README.md).
4. Remove the environment variable and restart Lastra to disable the adapter.

The reader exchanges timecode and a movement indicator over local pipes. It sends no project name, file path or timeline identifier to the deck. It takes two samples of the same timeline before reporting movement. A manual seek changes the reading just like playback. Matching samples can also occur during looping. The display discards old readings, interrupts hung readers and releases the child process when the view closes or stops requesting data. If scripting is unavailable, the existing shortcut controls remain usable.

The installed Blackmagic scripting reference dated 24 July 2026 documents `Timeline.GetCurrentTimecode()` but gives no getter for playing or paused status or individual Fairlight channel gain. A relative jog remains shortcut-based. A Fairlight preset changes the mix and cannot provide the verified readback required by the fader. Lastra does not apply presets or write timecode.

Run `python -I -B test/fixtures/resolve-reader.py` and `node --test test/resolve-reader.test.js test/creative-workspace.test.js` to check the reader with synthetic projects, timeline changes, drop-frame labels and stalled pipes.
