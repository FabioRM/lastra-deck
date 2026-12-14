# Investigate a shortcut

Bring the target app to the foreground and open **Deck Keys → Search shortcuts → Details**. The report uses the same foreground and revision checks as search and identifies the application without copying the window title. It shows the Windows keyboard layout identifier, detected mode and configured shortcut language when available. It lists the command Lastra expects, any local replacement, the catalog combination where available and the first reason a command is blocked. A local override describes Lastra's configuration. The native application's current keymap remains unverified.

An enabled single chord is compared with other available commands in the same app, excluding distinct known contexts and alternate IDs for the same action. Every step is checked against active Lastra global bindings and optional CSV observations. For Ctrl+Alt, the Windows keyboard mapping is queried for common AltGr symbols. This sample can miss other characters. Physical scan codes, arbitrary multi-key sequences and app-specific remapping can also escape detection. Opening Details sends no keystroke.

## Compare a local keymap

In the editor open **App shortcuts**, select the specific Windows reference or starter in **App**, and choose **Compare keymap**. Select a local file up to 4 MiB and 20,000 commands, encoded as UTF-8 or BOM-marked UTF-16. Search the comparison or filter by result. **View catalog entry** returns to the matching command with its existing context and execution guards. Closing the comparison clears its results. The file stays in the editor process and the comparison never changes a shortcut.

For a creative app, prepare a comma- or tab-separated table with the headers below. Copy the exact command and panel names from one preset. Use one line per alternative. Keep a blank Shortcut cell for an explicitly unassigned command. The Context and When columns are optional. Italian headers Comando, Contesto, Scorciatoia and Quando also work.

```csv
Command,Context,Shortcut
Undo,Edit menu,Ctrl+Z
```

A missing row means absent from that export. A missing command in the reference, uncertain panel precedence or a different condition needs review. A partial export does not establish which commands the app supports. Binary presets, raw HTML and proprietary formats need conversion to the table first. Record the app version, language, layout and preset separately.

VS Code family keybindings.json files use command identifiers, ordered strokes and exact when clauses. User files typically describe changes only, so the comparison does not flag other commands as absent. A leading minus sign on a matched command is a removal rule. Entries with command arguments require manual inspection. The tool skips the argument values and does not evaluate conditions. A match in a file cannot establish the running app's effective keymap or prove delivery.

## Session observations

In the editor open **App shortcuts → HotKeysList CSV**. Select a local comma-separated file up to 256 KiB with a Hot Key or Hotkey column, or place the combination in the first column without a header. Use UTF-8 or UTF-16LE with a byte order mark. The importer accepts single chords in Lastra notation, counts unsupported rows and merges duplicates. It rejects files exceeding 4,096 nonempty rows or 1,024 characters per row. Only normalized combinations, counters, import time and the local OS version are kept in memory. Clear them in the same section or restart Lastra. An invalid replacement leaves the previous snapshot in place. A match indicates a past observation and cannot identify the owner.

For each Windows build compare a fresh [HotKeysList](https://www.nirsoft.net/utils/hot_keys_list.html) export with a known, harmless global binding and repeat after unregistering it. Check Windows-key combinations and F13–F24 separately. For a single disputed chord, [Hotkey Detective](https://github.com/ITachiLab/hotkey-detective) can help investigate the receiving process. Review the utility's elevation requirements and use a disposable session where triggering that chord is safe. Record the Windows build, layout, active app, chord and observed result locally. Lastra neither installs nor starts these tools. Both native checks are pending.
