# Integration setup in the editor

Open **Integration setup** to see OBS Studio, Spotify Connect, VS Code, Claude Code, ChatGPT, Service health and Windows audio. Select an integration to see its observed status, controls and permissions that Lastra can report. **Refresh status** rereads existing local state. It does not start a provider check, authorize an account or run a control.

**Not observed** means Lastra has no suitable local evidence for that state. Spotify may show an account as configured before a playback observation arrives. Workspace trust is reported from the local VS Code extension. Browser sign-in and Windows microphone privacy remain unobserved in this inspector.

**Open existing settings** opens the configured local file in the system editor. If the file does not exist, use the setup guide or the original app view’s setup control. **Open Windows Sound settings** opens the existing device picker. The inspector never adds a view, modifies a profile or installs an extension.

## Configure and check

- **Spotify Connect** accepts a public client ID for a new or empty configuration. Existing IDs stay in place. Use **Connect Spotify** to authorize in your browser and **Test Spotify connection** to check playback device access. A recent reading can be reused during the provider cooldown. No playback command is sent.
- **ChatGPT** accepts a name and a supported chat or Project link. Saving appends a canonical URL without the query or fragment. Duplicate links and malformed settings are rejected. **Validate saved links** checks local format only. It cannot verify sign-in or access to a private conversation.
- **OBS Studio** refreshes an existing session without switching scenes. **Windows audio** reads endpoint availability without changing levels. **VS Code** and **Claude Code** check local session reports without running tasks or granting permissions.
- **Service health** can test the first configured service when the monitor is available. The manual check shares the concurrency limit and stays out of alert counters and history. It can fail while a scheduled check is busy.

Use the explicit check button to test a provider. Checks are serialized, with a two-second interval between starts. The lock and view-only guards also apply. Review the control list and permissions before adding a view.

The observation and check responses contain only fixed setup labels, availability, permission summaries and observation times. Credentials, account and device names, workspace names, service endpoints, saved links and file paths stay out of its responses.
