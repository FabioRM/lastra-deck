# Lastra Creative tools

In Apps → Creative tools, keep a supported editor in the foreground on the main display. The deck follows the active Windows application and current profile page. It supports Premiere Pro, Photoshop, Illustrator, DaVinci Resolve and Blender. **Available key IDs** shows the assigned hotkeys available on the current page and persistent bar.

Choose **Edit tool mappings** to create or open `creative-tools.json` in the Lastra data directory. Replace the example key IDs with your own. The `apps` object is keyed by executable name. For example, an entry for Premiere Pro could use this structure.

```json
{
  "version": 1,
  "apps": {
    "adobe premiere pro.exe": {
      "tools": [
        { "name": "Frames", "down": "previous-frame", "up": "next-frame" },
        { "name": "Timeline zoom", "down": "zoom-out", "up": "zoom-in" }
      ],
      "groups": [
        { "name": "Transport", "keys": ["play-pause", "mark-in", "mark-out"] },
        { "name": "Export", "keys": ["export"] }
      ]
    }
  }
}
```

A tool is enabled only when both directions are available. Each step invokes one assigned shortcut. For single-frame navigation bind the two directions to the editor’s previous and next frame commands. Focus the timeline first. The inner ring uses one step per detent and the outer ring uses two. The slider and dial show a relative offset, limited to ten steps per gesture. Release to send the displayed number of steps. A tap resets the offset. The count measures dispatched commands. The application determines how each shortcut affects its document.

Use the same mapping for brush size, opacity, colour presets, exports and workspace shortcuts. Only single hotkey actions are eligible. Keys with confirmations or release actions remain on the normal deck. A changed window or page interrupts pending steps.

## Optional Premiere context

With Premiere Pro 25.6 or newer, load this directory’s manifest using Adobe UXP Developer Tool. In Premiere open the Lastra panel. Choose **Choose file and share** and save `lastra-premiere.json` alongside `creative-tools.json` in Lastra’s user data directory. Choose a dedicated new file, since this panel replaces its contents. Leave the panel active while sharing.

Once per second the panel writes the active project and sequence names, the playhead position in seconds and a timestamp. It never writes the project path or sends commands to Premiere. Lastra hides readings after 3.5 seconds and when Premiere is no longer the active editor. **Stop sharing** clears the file. If Premiere closes unexpectedly the last reading may remain on disk. Delete that file if needed.

See the [Adobe Premiere Project API](https://developer.adobe.com/premiere-pro/uxp/ppro-reference/classes/project/), [Sequence API](https://developer.adobe.com/premiere-pro/uxp/ppro-reference/classes/sequence/) and [UXP manifest permissions](https://developer.adobe.com/premiere-pro/uxp/plugins/concepts/manifest/).
