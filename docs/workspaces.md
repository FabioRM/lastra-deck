# Workspaces

Open **Apps → Workspaces → Save current layout**, enter a name and select up to eight visible windows. **Add a key to this activity** uses a free cell on the activity’s manual page. When that page is full, Lastra uses a Workspaces page. **Open workspace** restores the saved placement and reports missing displays or ambiguous application windows.

**Edit workspaces** opens `%APPDATA%\Lastra\workspaces.json` for custom launch arguments and PowerToys shortcuts. The profile editor also accepts a **Restore workspace** action with a saved workspace ID.

```json
{
  "version": 1,
  "workspaces": [
    {
      "id": "work",
      "name": "Work",
      "apps": [
        {
          "target": "%LOCALAPPDATA%\\Programs\\Microsoft VS Code\\Code.exe",
          "placement": { "display": "primary", "x": 0, "y": 0, "width": 0.55, "height": 1 }
        }
      ]
    },
    {
      "id": "studio",
      "name": "Studio",
      "powerToysShortcut": "%USERPROFILE%\\Desktop\\Studio.lnk"
    }
  ]
}
```

For each app, give its full executable path and an optional `args` array. Set `display` to `"primary"` or the numerical display ID shown in Workspaces. Coordinates and dimensions are fractions of that display's work area. Omit `placement` to show the app without changing its bounds.

Lastra reuses a single matching window or starts the app and waits for its window to appear. The app view reports individual results, including when several windows match the same executable, a display is missing, or Windows cannot confirm the saved bounds.

To reuse a layout captured in PowerToys, open the PowerToys Workspaces editor and create a desktop shortcut for the layout. Save the path to that shortcut as `powerToysShortcut`. PowerToys handles the launch and arrangement for those entries. [PowerToys Workspaces](https://learn.microsoft.com/en-us/windows/powertoys/workspaces)

## Move one window

In **Apps → Windows & files → Windows**, tap **Arrange** next to the window. Choose a monitor and one of eight zones within its work area. Lastra converts the coordinates to physical pixels and checks where Windows placed the window. Apps with minimum dimensions can refuse a small zone. If the title, position, display layout or session changes, select the window again. The selection expires after one minute.

For **Virtual desktops**, select an existing desktop number from 1 to 12 in Task View order. This optional control requires a compatible, trusted local copy of [VirtualDesktop11.exe](https://github.com/MScholtes/VirtualDesktop) for your Windows build. Lastra neither downloads nor bundles it. The first move asks you to select the program and approve its path and SHA-256 for the session. It runs with your permissions. Lastra checks the file and window again and asks the helper to move the selected window by handle and verify its destination. The current desktop stays active. Use Win+Tab to find the window if verification fails.
