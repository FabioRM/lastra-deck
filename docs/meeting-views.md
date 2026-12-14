# Meeting controls

In Apps, select Microsoft Teams, Zoom Workplace or Google Meet. The join button appears for the next event in the calendar selected on the dashboard when it contains a supported link for this app. Lastra checks the calendar file and the event again before opening the link. The view receives an opaque join token and start time. It does not need the URL or event title.

Keep the call in the foreground on the main screen. If the toolbar is hidden, reveal it and tap **Refresh**. The Windows microphone line reports whether all known capture inputs are muted. The meeting microphone line reports the state indicated by the call's own mute or unmute button. Either may be unavailable. Unmuting in the meeting leaves Windows mute unchanged.

The shortcuts on this page invoke the matching visible button using [Windows UI Automation](https://learn.microsoft.com/en-us/dotnet/framework/ui-automation/invoke-a-control-using-ui-automation). The call must expose a unique leave button and a clear microphone action. The video control also requires a recognised camera action. Unmuting, starting video and leaving require confirmation. Check the call window for the result, including any follow-up prompt from the app.

## Supported contexts

- Microsoft Teams uses the `ms-teams.exe` desktop window.
- Zoom Workplace uses the desktop meeting window of `zoom.exe`.
- Google Meet uses Chrome or Edge with a single visible document exposing a standard HTTPS meeting URL through its accessibility interface.

The adapter recognises a limited set of English and Italian button labels. It declines ambiguous toolbars, group-wide commands such as Mute all, unsupported browser views and pre-join screens without a leave action. The Windows helper checks the foreground handle, process, app context and requested action again before invocation. It does not send fallback keyboard input. If the app does not expose a compatible toolbar, use its native controls.

Only a visible, recognised meeting view refreshes automatically. Unavailable views wait for a manual refresh. The reader runs outside Electron and returns action names only. Closing the page invalidates the displayed controls.
