# Voice tools

## Discord

Open **Apps → Discord → Edit channels and permissions** to create or open `discord.json` in the Lastra data directory. For example, replace the example server and channel numbers with your own.

```json
{
  "voice": false,
  "channels": [
    {"name": "Team", "url": "https://discord.com/channels/123456789/987654321"}
  ]
}
```

Save up to 24 channel links. Direct message links can use `@me` in the server position. Each tap rechecks the local file. Links open in the registered HTTPS handler. No Discord account token is needed.

The Windows app mixer uses the executable path of a visible Discord, Canary or PTB desktop window to match one group of audio sessions. Volume changes use five percentage points and verify the actual Windows sessions. Conflicting levels, an ambiguous client or a changed session disable or reject writes. Windows microphone mute and Windows app mute are independent.

Set `voice` to `true` to authorise reading visible microphone and deafen buttons in the foreground desktop client while this view is open. The read-only Windows UI Automation helper recognises English and Italian action labels and returns only the two states. A missing or ambiguous button means unavailable. These are local UI observations and cannot establish a server-side mute. No keystrokes or Discord API commands are sent.

## Voicemod

The optional [Voicemod Control API v1](https://control-api.voicemod.net/api-reference/) needs the partner client key issued by Voicemod. Supply it to the Lastra process as `LASTRA_VOICEMOD_CLIENT_KEY`. No client key is distributed. Start the trusted Voicemod app before connecting. **Apps → Voicemod → Connect** uses the unencrypted local WebSocket at 127.0.0.1 port 59129, path /v1/. The local endpoint receives the client key. Use it only on a trusted PC. Only enabled voices are listed. The selected key shows a dot. State comes from the provider, including changes made outside Lastra.

Tap a voice to select it or use **Hold** beside a voice for a temporary effect of up to 15 seconds. The changer and local monitoring are separate toggles. Release, pointer cancellation or lost capture asks Voicemod to restore the previous voice. An operator change takes precedence. Disconnecting or hiding the view sends a best-effort restore if needed. If the socket drops, always check the current voice in Voicemod. A toggle with no confirmed outcome is never retried automatically.

The automated tests use local WebSocket fixtures and synthetic Discord controls. Neither an approved partner key nor access to live accounts is part of the test.
