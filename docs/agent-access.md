# Agent access

Lastra includes an optional local MCP server. It shares the running Windows instance with clients under the same Windows user. The desktop Settings window lists granted clients and their connection status.

1. In **Lastra → Settings → System**, open **Agent access → Enable local agent access**.
2. Switch to the activity you want the client to use. Choose a permanent grant under **Grant access**. Start with **Deck layout** if you only need inspection.
3. Select **Register** beside **Claude Desktop**, **Claude Code** or **Codex** and review the permission. Restart that client. Use a separate grant for each one.
4. Run the client's `connection` tool to check the local session and scopes. Use **Clients** under **Agent access** to see or revoke a grant. **Pause agent access** disconnects all clients until resumed. Locking or suspending Windows also closes the connection.

## Managed Windows setup

Install Node on PATH and open Claude Desktop once before registering it. Lastra updates the [desktop MCP configuration](https://modelcontextprotocol.io/docs/2026-07-28/develop/connect-local-servers) under the Windows roaming Claude folder. For [Claude Code](https://code.claude.com/docs/en/mcp) and [Codex](https://learn.chatgpt.com/docs/extend/mcp?surface=cli), the matching CLI executable must be on PATH. The CLI registration is for this Windows user across projects. Lastra passes the following argument lists directly to those programs, with the paths and IDs filled in.

```text
claude.exe mcp add --scope user lastra-<short-id> -- "<node.exe>" "<bridge>/stdio.js" --managed "<agent-access.json>" <full-id>
codex.exe mcp add lastra-<short-id> -- "<node.exe>" "<bridge>/stdio.js" --managed "<agent-access.json>" <full-id>
```

The argument list identifies a grant. Its Windows-protected credential stays in Lastra. **Remove registration and revoke access** revokes the grant first and removes the matching client entry. If you have replaced the entry or moved the bridge, check the client manually. Other entries stay in place.

## Claude Desktop extension and manual configuration

Run `npm run build:mcpb` on Windows x64 for the [Desktop extension](https://github.com/modelcontextprotocol/mcpb/blob/main/MANIFEST.md). The build extracts the archive into an isolated folder and checks discovery, profile exchange and Windows credential support. Open the unsigned `out/lastra-<version>-win-x64.mcpb` in a client that accepts local extensions. Use **Grant and copy setup** and supply the `LASTRA_AGENT_CREDENTIAL` value to the extension's sensitive field. Use either the extension or managed registration to avoid duplicate servers. Remove a manually installed extension in the client and revoke its grant in Lastra.

For temporary grants and other clients, use **Grant and copy setup**. The copied setup uses a JSON `mcpServers` entry. For a client with its own settings format, copy the same command, argument, and environment variable into its stdio server settings. Run `node extensions/lastra-mcp/stdio.js --check` with that environment to check the connection from a shell.

## Interactive layout preview

Clients advertising the [MCP Apps UI extension](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) and `text/html;profile=mcp-app` can display `preview_profile` and `profile_layout` in an interactive panel. Select a sheet, filter by key ID or widget type, and select a tile to see its grid position and span. The persistent bar stays visible across sheets.

The preview renders the existing result locally. It cannot run commands, edit the layout or open network connections. Reading the active layout still requires that client's layout grant. An offline preview works on a supplied profile. Clients without the extension retain the text result and structured content where supported. Restart the stdio bridge after an update to pick up the new resource.

The standalone test client checks discovery, protocol compatibility and read latency. The verification guide includes a reversible draft-to-action example and steps to diagnose a disconnected client. [MCP verification](mcp-verification.md)

For a short inspection, choose **Agent access → Grant read access for 15 minutes** and select a read scope. The client’s `connection` response includes `expiresAt` in Unix milliseconds. Lastra shows its expiry under **Clients**. At expiry Lastra closes the connection, discards pending responses and rejects reconnects with that grant. Restarting Lastra preserves the original expiry. Use **Revoke access** to end it earlier.

For a configured project, choose **Agent access → Grant access to one project** and select its read grant or the grant that includes reviewed commands. The client sees only that project and commands explicitly configured for its folder. The `connection` response includes `projectRestricted: true`. Editing the project configuration invalidates the current grant’s connection and pending reviews. Issue a new grant for the updated project. [Project inventory and command review](mcp-projects.md)

**Deck layout** returns stable IDs and positions for the current page, its fixed editing controls, and the persistent bar. If you switch to a different activity, Lastra stops serving that layout to clients granted the previous activity. **Provider availability** reports whether local audio, media, telemetry, and OBS are available. It omits raw readings and private content. Windows Data Protection binds each credential to the Windows user.

Open **Tools → Apps → Action history** to see the short client reference, operation, target, timestamp, and outcome. Once a review opens, Lastra records one final entry even if the review is declined, cancelled, expires, or loses its target. The earlier request entry records whether Lastra accepted the MCP call. The final entry records the result of the review. Device, media and workspace targets use opaque aliases. The history omits request arguments, provider responses, and private names.

The `capabilities` tool and `lastra://v1/capabilities` resource include examples, permissions, and readiness for each tool. Input and output schemas are published once by `tools/list`. Follow its cursor to see additional entries. MCP revision 2025-06-18 supports structured tool results. Earlier supported clients receive the same result as JSON text.

## Local commands and live updates

From the checkout, run `node extensions/lastra-mcp/stdio.js --list` offline to read operation names, argument schemas and effects. Set up a scoped client as above and supply `LASTRA_AGENT_CREDENTIAL` only through its environment. In PowerShell, use the same command with `--call connection` to see the operations granted right now. Use `--call registered_action` with the JSON request described below for a saved action. A rejected request returns a nonzero exit code. Keep secrets out of command arguments and logs.

For live changes, `--watch` accepts an optional JSON object with the filters from **Follow deck changes** below. Read one JSON record per line. The first carries a cursor. Save subsequent batch cursors to resume via `after`. On `resyncRequired`, read a fresh snapshot. Ctrl+C disconnects. The client drains extra pages on notification and does no idle polling.

One-shot requests and subscriptions already share the authenticated Windows pipe, scopes, activity restrictions, request validation, local approvals and Action history with MCP. Node clients can also call `connectAgent` in `src/main/mcp-client.js` with the credential, use `await link.call(name, args)` and close the link in a finally block.

### A second face for a key

In the key inspector, enable **Script face**, choose a state such as `build`, and set the active label, Lucide icon, colour and freshness window (5–3600 seconds). Save the profile. Grant **Publish declared key states** for that activity to the script. For example, from a shell that preserves quoted JSON arguments:

```sh
node extensions/lastra-mcp/stdio.js --call script_state '{"name":"build","active":true}'
node extensions/lastra-mcp/stdio.js --call script_state '{"name":"build","active":false}'
```

True displays the alternate face on every placement. False restores the ordinary face. Neither changes the action. Refresh before expiry, otherwise the ordinary face shows a stale marker. The shortest timeout wins when multiple keys use one name. Lock, revocation and changing activity or reloading the profile discard the in-memory state. Only names declared by a placed key in the current activity are accepted.

## Deck links on Windows

On the standard Windows deck, enable **Allow deck links with confirmation** in the notification area menu. Use the same switch to remove the association. Lastra uses [Electron protocol registration](https://www.electronjs.org/docs/latest/api/app#appsetasdefaultprotocolclientprotocol-path-args) for `lastra-deck://`. The `lastra://v1/` resource names in MCP are separate.

A script, another deck, or an NFC shortcut can open these links. Every request needs local approval. A URL does not identify its sender. Check the target displayed on the panel before accepting. A locked page, blocked session, desktop reveal, focus screen or view-only mode prevents a request. Action history records rejected calls without storing the incoming URL.

| Example | Effect after approval |
| --- | --- |
| `lastra-deck://v1/activity?id=meeting` | Switch to the reviewed activity profile |
| `lastra-deck://v1/view?id=stats` | Open Stats |
| `lastra-deck://v1/page?id=home` | Open the saved page in Deck Keys |
| `lastra-deck://v1/widget?id=cpu` | Expand the visible widget with this ID if expansion is enabled |
| `lastra-deck://v1/banner?id=focus` | Show a labelled external banner for up to one minute |
| `lastra-deck://v1/banner?id=clear` | Clear the external banner while retaining live indicators |
| `lastra-deck://v1/action?page=home&id=music&gesture=tap` | Request the saved key from the displayed page through the local action review |

Replace the IDs with the ones from your profile. Use plain letters, digits, hyphens and underscores. Prefix a persistent bar key with `bar:`. Supported gestures are `tap`, `hold`, `double` and `confirm`, subject to the saved definition. A changed target invalidates the review. Links cannot supply actions, paths, keyboard input or extra parameters. For banners use `focus`, `break`, `live`, `muted` or `clear`. A link banner is a reminder from an external source. Check the live microphone and OBS indicators for device status.

## Start with a workflow prompt

Use `prompts/list` and follow its cursor to browse layout planning, shortcut audits, audio and OBS diagnosis, profile migration review, and macro troubleshooting. Retrieve a prompt with `prompts/get`. Give it a `project` and `goal` when useful, an `activity` for layout planning, or a `provider` for diagnosis. The prompt links to the bundled resources and guides the MCP client toward a draft or report you can inspect.

## Terminal permissions

Use the [optional terminal review adapter](terminal-review.md) to review a reported command or file change on the deck. A separate local grant, `terminal-permissions`, exposes `agent_permission`. A regular choice grant cannot issue permission requests.

## Read a paired screen over HTTPS

The optional reader reuses the Companion HTTPS listener. A trusted host can show the labels currently visible on a paired phone while that phone keeps its page open. The reader cannot press keys, subscribe to events, access files, or use local agent tools.

1. Pair the phone with Companion. Edit that device, choose the controls it may see, enable **MCP read-only shared page** and save. Copy the device ID shown there.
2. Configure an existing OAuth authorization server to issue signed JWT access tokens for the specific HTTPS resource `https://<companion-address>:<port>/mcp`. Register the client at that server. Restrict its subject, audience and scope. Lastra provides no sign-in page and issues no tokens.
3. Before launching Lastra, supply `LASTRA_MCP_PAIRED_TRUST` as one JSON object. Use the exact issuer, client ID and subject of the approved reader, the paired ID, and the issuer's public RSA signing key obtained through a trusted channel. Example with placeholders only

```json
{"issuer":"https://issuer.example","clientId":"desk-reader","subject":"viewer","deviceId":"paired-device-uuid","jwk":{"kid":"key-1","kty":"RSA","alg":"RS256","use":"sig","n":"public-modulus-base64url","e":"AQAB"}}
```

4. Start Companion, verify the certificate on the reader and open the paired phone page. The endpoint stays off without a valid trust entry. Never put private signing keys, tokens or passwords in the trust entry. Restart with an updated public key when the issuer rotates keys.
5. Connect a [Streamable HTTP client](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) supporting JSON replies and MCP 2025-11-25. [Protected resource metadata](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization) is available at `/.well-known/oauth-protected-resource/mcp`. Present a Bearer access token on every POST. The pinned key must be 2048–4096 bits. Use RS256, type `at+jwt`, a matching key ID, exact issuer, subject, client ID and resource audience, a token ID, issued and expiry times at most five minutes apart and only the scope `lastra:paired:read`. Browser origins must match the Companion origin. Cross-origin browser clients are unsupported.
6. Read `lastra://v1/paired/page` again after reconnecting. The response includes only the selected page ID, column count and button labels. Clear the display on loss of access. There is no event replay or server-side session to resume. Switching activity, locking Windows, losing the phone connection or disabling the grant stops reads. Revoke the device on the PC for immediate removal. Token revocation at the issuer alone can take until token expiry because verification is offline.

`node --test test/companion-mcp.test.js` covers TLS on Windows loopback with temporary keys, separate grants, activity and lock changes, interrupted requests, a fresh snapshot after reconnection, expiry and revocation. A real external issuer and a second physical host have not been tested.

## Read a profile or provider snapshot

Use `profile_snapshot` or `lastra://v1/deck/profile?section=keys&limit=10` with the **Deck layout** grant. Select `summary`, `pages`, `keys`, `widgets`, `bar`, `rules`, or `navigation`. Filter a list with `query`, choose its page with `page`, and pass `nextCursor` as `cursor` to continue. If the profile revision changes, restart the list from its first page. Key payloads, widget contents, and window-title text stay on the deck.

Use `lastra://v1/deck/providers` with the **Provider availability** grant. Sources report their availability and freshness. Sample times use Unix milliseconds. The profile summary gives dimensions in both logical display units and physical pixels. The `lastra://v1/reference` resource links to the action fields, setup guides, shortcut sources, and an example profile.

Grant **Telemetry and monitoring** separately to use `telemetry_read` for current and recent Stats readings, power, Lastra resource usage, and redacted configured monitoring. [MCP telemetry and monitoring](mcp-telemetry.md)

Grant **Windows audio readings** separately to use `audio_read` for volume, mute, devices, the app mixer, and signal peaks. [Windows audio readings](mcp-audio.md)

Use the separate **Windows media readings**, **Spotify Connect readings**, or **OBS production readings** grants for transport, device, and production state. Request labels and titles explicitly when useful. [MCP media and production](mcp-media.md)

## Follow deck changes

Subscribe to `lastra://v1/deck/events?types=page,foreground,action,profile` with **Deck layout**. **Provider availability** enables `audio`, `playback`, `providers`, and `alerts`. Omit `types` to use the permissions of your current grant. Audio reports endpoint availability and mute state. Playback reports transport status. Alert events report counts.

When the client receives `notifications/resources/updated`, call `events_since` or read the resource using `after` with the last returned `cursor`. The same call works as a bounded polling fallback. Continue with the returned cursor while `more` is true. Lastra coalesces repeated state updates and retains the latest 120 events in memory. When a cursor expires or the session is reset, `resyncRequired` tells the client to refresh its profile or provider snapshot. Subscribe again after reconnecting. A playback subscription reads Windows media at the configured interval when the deck has no recent default-player sample.

## Navigate the touchscreen

Grant **Deck layout and Deck navigation** for the active activity. Use `deck_navigation` with `command:"inspect"` to read the current surface, saved pages, view, page match reason, target availability, lock and follow state, and appearance. Use `command:"surface"` to show the Lastra deck on its configured display. The surface ID is `deck`.

Use `command:"view"` with `view:"dashboard"`, `"keys"`, `"stats"`, `"apps"`, or `"obs"`. Use `page` with a saved page ID, `home` to return to the first page, or `stats` with a `tab` such as `"cooling"`. The `lock` and `follow` commands take an `enabled` boolean. Enabling follow clears a manual page override. Use `appearance` with a listed `setting` and `value`. View-only mode allows navigation and blocks changes to lock, follow, and appearance. The surface reports display rotation and dimensions, along with support for brightness and display wake.

## Request a saved key action

Grant **Deck layout and Request saved key actions** for the active activity. Use `profile_layout` for the displayed page ID and revision. Use `profile_snapshot` to see a saved key's gestures. On Deck Keys, `registered_action` can request an assigned gesture on a saved page key. Use `bar:` before a persistent bar key ID and pass the displayed page and revision.

```json
{ "command": "run", "page": "home", "id": "saved-key", "gesture": "tap", "revision": 7, "idempotencyKey": "example-001" }
```

Lastra shows the client, saved key, gesture, target, and configured steps on the deck. Tap **Approve once** to run it or **Cancel** to decline. The request expires after 60 seconds. Changes to the grant, page, surface, or required foreground target stop the request. View-only mode blocks execution. The returned request ID supports `status` and `cancel`. Cancellation stops pending steps. A command already delivered to Windows can still take effect.

Use the same `idempotencyKey` with the same arguments to recover the request and avoid a second run during the current Lastra session. Completed request IDs are retained for 30 minutes. `confirmed` reports completion with the available readback. `unconfirmed` covers Windows input and other steps that the target app must confirm. The tool reports redacted step results, and **Apps → Action history** records the caller, stable target, time, and outcome.

While a macro is running, `status` includes its current step path and attempt, with repeat iteration when applicable. `steps` accumulates completed step outcomes and `stepCount` counts observed steps. The response reports at most 100 step records. Once the macro finishes, the final trace includes skipped branches. Command arguments, provider messages, and clipboard contents stay outside this progress response.

### Request a displayed control

Grant both `layout` and `surface-actions` for the current activity. Call `surface_controls` with no arguments.
Use its page and revision and one returned ID with `surface_action` and the same run, status, cancel and retry
protocol as a saved key. Only `tap` is supported. Each request shows the exact command or timer on the deck
before execution. A successful handoff to an external application reports `unconfirmed`.

On Deck Keys the list contains the preset countdown and stopwatch of visible, unconditional, unstacked timer
widgets. On a manually selected App view it contains built-in open, launch and media commands. Automatic
app selection, custom commands, arbitrary arguments and simulated pointer input are excluded. Changing
the session, profile, page, activity, screen size or target invalidates pending requests.

## Work with a profile offline

Use [profile_exchange](portable-exchange.md#offline-mcp-exchange) for file contents, templates and starter packs, or [widget_package](widget-packages.md#offline-authoring-through-mcp) for widget manifests.

Use `validate_profile` or `preview_profile` with a supplied profile object. Validation uses the desktop editor's rules. Preview returns the grid, positions, and fixed editing keys for the requested page and orientation.

Use `simulate_gesture` with a supplied profile, a page and key ID, and `gesture:"tap"`, `"hold"`, or `"double"`. Use `page:"bar:"` for a persistent key. Supply foreground and provider conditions as fixtures, or add an ordered `timeline` of changes in milliseconds. The result includes the expected deck status, delayed branches, skipped steps, and simulated effects. A confirmation requires `confirmed:true` in the fixture. This tool never sends input to Windows or contacts a provider.

With **Draft edits**, `gesture_fixture` can save a sample scenario and expected result locally. Run it against another revision of your draft to detect changed behavior. [Gesture regression fixtures](gesture-fixtures.md)

```powershell
node extensions/lastra-mcp/stdio.js --validate profiles/default.json
node extensions/lastra-mcp/stdio.js --preview profiles/default.json
```

## Active productivity views

With **Active productivity view**, call `productivity_view` with a `source`. Keep that view visible on the panel. The permission covers saved labels and available commands on the selected view. It excludes message content, saved URLs, meeting tokens, app paths and unpublished editor drafts.

| Source | Open on the panel | Available requests |
| --- | --- | --- |
| `projects` | Projects | Repository, issues or documentation |
| `chatgpt`, `claude` | Matching app | Saved chat or project link |
| `web-embeds` | Web embeds | Configured embed |
| `browser-tabs` | Browser tabs | Switch to a shared tab or open its registered home page |
| `agenda` | Dashboard | Review the next event title or join using its validated meeting link |
| `timers` | Deck Keys | Pause, resume or restart an existing timer |
| `snippets`, `notes` | Matching app | Review a stored template or note excerpt |
| `notifications` | Windows notifications | Review a visible, unmuted notification excerpt |

With **Request productivity controls and selected previews**, use `productivity_request` with `command:"request"`, a source, its target alias, a listed action and a unique `idempotencyKey` of 8–64 letters, digits, underscores or hyphens. Check the destination on the panel. Use the same tool with `command:"status"` and the returned `request` ID, or cancel before dispatch. Targets are resolved again after approval. An approved `output` returns the reviewed excerpt once, up to 4096 characters. Check the excerpt for private data before sharing it. Requests expire after a minute. Restarted timers may activate local completion rules.

Use the separate meeting grants for microphone mute and camera off. For private layout drafts use `profile_draft` and the visual preview on your own revision.

## Reusable text and selected clipboard pins

Call `snippet_preview` offline to render a prompt, reply or plain text. Supply up to eight named variables. Review the rendered text, resolve any missing fields and keep the returned digest.

```json
{"kind":"prompt","template":"Summarise {{topic}} for {{audience}}","values":{"topic":"timers","audience":"new users"}}
```

With a separate **Request copying reviewed text** grant, submit the same fields plus `command:"request"` and the digest to `snippet_copy`. Lastra recomputes the digest and displays the full rendered text on the deck. Approval replaces the Windows clipboard once. It never simulates Paste or sends a message.

To share a single saved item, first preview it in **Apps → Pinned clipboard** on the deck. With the **Request a selected clipboard pin** grant the client can ask `pin_share` for `{"command":"request"}`. Keep the same preview open, read the local approval and check the client. The tool cannot enumerate pins, read the current clipboard or access an unsaved capture.

Both operations return a request ID. Poll the same tool using `{"command":"status","request":"…"}` or cancel with `command:"cancel"`. Requests expire after 60 seconds. Only the requesting client receives the approved pin text and only on its first successful status read. Changing selection, disconnecting or revoking access invalidates a pending share. An interrupted delivery needs fresh approval. History stores the outcome without the text.

## Linked devices and simulators

Grant **Visible devices and simulator state** to inspect selected controls. Add **Request a linked device action** only for clients that need to request changes. The grant can disclose room names, labels, button text and state. Scene and Companion buttons can trigger external automation.

1. Call `integration_view` with `{"source":"catalog"}`. Discovery reports unsupported, hidden and visible providers without opening connections. Choose a view manually on the deck. Connect the device there, then read the same source. Check the returned status, operations and any read-only reasons.
2. Select a row by its operation. The opaque target binds the client, activity, command and state. Pass `nextOffset` as `offset` for another page.
3. Use `integration_request` with `command` set to `request`, the source, target, `action` set to `invoke` and an 8–64 character `idempotencyKey`. Confirm the exact operation on the deck. Request `status` or `cancel` with the returned request ID. Cancellation stops pending review. An accepted command can have external effects that Lastra cannot verify. Check the provider before retrying.

| Source | Available operations |
| --- | --- |
| `home-assistant`, `local-lights` | Read configured rows and request only their offered controls. No discovery, pairing or editing. |
| `desk-lighting` | Select a scanned OpenRGB lighting preset. Composite presets involving audio or workspaces stay local. |
| `submixes` | Voicemeeter A1 and B1 bus mute and routing with mixer confirmation and readback. Use `audio_route` for Windows playback routing. |
| `bitfocus` | Read labelled Companion Satellite buttons and request a single press and release. Use `obs_action` or `obs_output` with the corresponding grant for direct OBS control. |
| `creative` | Request one enabled shortcut or one step on a configured dial. The local review includes the shortcut. |
| `control-surfaces` | Read connected MIDI and OSC feedback. Send one of five steps on an enabled fader. Physical surfaces and paired decks keep their existing registered key bindings and feedback. |
| `flight`, `simhub` | Review a simulator key or read the current visible race widget. Race telemetry is read only. |

Jellyfin sessions and watchlists use the separate [production tools](mcp-media.md). Local controls retain their own permissions and availability checks. Client grants do not enable devices or expose raw network endpoints.

## Route reports and handoffs

Grant **Read selected workflow reports + Publish agent run activity** for one activity. Open **Apps → Agent activity → Edit workflow rules**. Save a local `agent-workflows.json` such as

```json
{
  "version": 1,
  "rules": [{
    "id": "desk",
    "project": "Studio",
    "prompt": "Summarize this cue and suggest one next step.",
    "triggers": ["manual", "job-failed", "alert", "meeting", "deck"],
    "cooldownSeconds": 60
  }]
}
```

Choose up to 12 rules. Set 5–86400 seconds between deliveries of each event type for each recipient. Review the exact prompt, project label, current page ID, event types and agent ID on the deck. Select **Enable for this session** for each destination. This creates a private inbox for that grant. **Send handoff** queues the manual prompt. The page ID follows the current deck at delivery. Keep prompts and project labels free of secrets.

* Job reports indicate a failed, nonzero or timed-out agent project command in the activity. They omit the command line and output.
* Alerts report an unacknowledged count. Deck gestures report outcome and step count. Agent actions do not feed back as deck presses.
* While the client polls, Lastra checks the selected local agenda at most once per 30 seconds per destination. A joinable meeting starting in the next five minutes or the previous minute sends its start time once. Titles and links stay local.

Call `workflow_reports` and pass the returned cursor as `after` on subsequent calls. Keep polling while interested. Each inbox retains up to 48 reports for 30 minutes in memory. A gap sets `resyncRequired` and returns the oldest available page. Deduplicate by cursor epoch and report revision. The receiving agent decides how to respond and can publish progress with `agent_run`. Reports never authorize commands.

Pause a rule to stop new delivery and keep existing reports. Disabling a route clears that recipient's inbox. Editing an active rule requires renewed activation for the recipient. Locking, changing activities, pausing agent access or restarting clears all routes. For an active agent project command, tap **Stop command** twice within five seconds to stop only the direct process. The deck cannot stop an unrelated terminal or an external agent through its progress card.

## Review a batch

Grant **Deck layout + Request saved key actions + Draft edits + Request reviewed batches** to one client. Use `profile_layout` for current key IDs and revision and `profile_draft` for temporary draft IDs. Submit up to eight operations to `batch`. Replace the example values with current ones.

```json
{
  "command": "preview",
  "mode": "parallel",
  "onError": "stop",
  "steps": [
    { "kind": "key", "page": "home", "id": "rehearsal", "gesture": "tap", "revision": 8 },
    { "kind": "draft", "draft": "0123456789abcdef01234567", "revision": 1,
      "edits": [{ "op": "add-page", "id": "notes" }] },
    { "kind": "key", "page": "home", "id": "timer", "gesture": "tap", "revision": 8, "after": [0, 1] }
  ]
}
```

Preview validates the edits without applying them. Check each target, dependency and confirmation point. Send `{"command":"run","batch":"<returned ID>"}` once. Repeating run returns the same report. Poll with `status`, interrupt with `cancel` or restore the original draft contents after completion with `undo`, using that same batch ID. Keep the connection and the deck visible during a run. Plans and reports expire 15 minutes after preview. A client can hold eight plans at once.

Sequential execution is the default. Parallel mode can edit independent drafts during a macro, with one saved gesture per wave. Every gesture still needs a local decision. The normal macro runner handles waits, guards, retries and cancellation. Combine changes for one draft into one step. Dependencies refer to earlier indices starting at zero. Declined, uncertain or failed results block dependent operations. The default stops after that wave. Set `onError` to `continue` for independent work. Cancellation can leave completed effects. Undo checks all edited revisions together, increments each restored revision and leaves saved gestures and the active profile untouched.

The stdio bridge supports [per-request discovery](https://modelcontextprotocol.io/specification/2026-07-28/server/discover) and [MCP Tasks](https://tasks.extensions.modelcontextprotocol.io/specification/2026-07-28/tasks) for running batches. Include the July 2026 protocol version and Tasks capability on the run request to receive a task when work is pending. Use `tasks/get` or `tasks/cancel` on the same connection. Approval stays on the deck. Other clients receive the regular batch report.

## Edit a temporary draft

Use `profile-settings` to define a `keyStyles` list. For individual keys use `style-key` with `surface`, `slot` and `settings`. Set a named `preset` or supply `surfaceStyle` directly. Optional fields include label, icon, color and embedded PNG image. Use null to clear a field. This operation preserves the action and gestures. Run the visual preview on the same revision to compare themes, text scales, contrast and sheet layouts. Private previews omit embedded backgrounds.

```json
{"op":"style-key","surface":"home","slot":0,"settings":{"icon":"timer","surfaceStyle":{"position":"top","size":"large","start":"#183452","attention":"pulse"}}}
```

With **Draft edits**, call `profile_draft` using `{"command":"create","source":"active"}` to fork the saved profile for the granted activity. Use `"source":"empty"` or `"source":"supplied"` to start a new draft. A supplied draft needs a `profile` object.

The tool returns a draft ID and a revision. With `command:"edit"`, send the ID as `draft`, the latest `revision`, and up to 32 edits. A batch creates one revision after its final layout passes validation. Each key operation uses a page ID or `"bar:"` as `surface` and a zero-based slot. Widgets use an instance ID and grid coordinates. A rejected batch keeps its previous draft.

```json
{
  "command": "edit",
  "draft": "0123456789abcdef01234567",
  "revision": 1,
  "edits": [
    { "op": "add-page", "id": "research", "name": "Research", "folder": ["Work", "Notes"] },
    { "op": "set-widget", "surface": "research", "widget": { "id": "load", "type": "system-metric" } }
  ]
}
```

Set `settings.folder` in a `page-settings` edit to move an existing page to a folder. Use an empty array to return it to the top level. The draft lists the proposed path for each nested page. Lastra validates the path with the editor’s Folder path rules and shows the exact change if you request profile approval.

Use `inspect` for the latest revision, `preview` for deck coordinates, or `discard` with its revision to close the draft. Drafts live in memory for the current Lastra session. A client can edit only its own drafts under the activity named in its grant.

### Draft a custom app view

With **Draft edits**, call `app_view_draft` and supply a custom app-view definition. Choose an executable basename or packaged app ID for app matching. The draft also accepts the optional title filter and launch URL supported by the custom app-view editor.

```json
{
  "command": "create",
  "view": {
    "id": "research",
    "name": "Research",
    "match": { "executable": "notepad.exe" },
    "widgets": [{ "id": "load", "type": "system-metric" }]
  }
}
```

Use the returned `id` and `revision` as `draft` and `revision`. `edit` accepts a batch of presentation, matching, shortcut, and widget changes. Lastra validates the complete batch, including the 4×4 widget grid. `fork` copies an exact draft revision into an independent draft with the supplied `newId`. `inspect` returns the draft definition, `preview` returns widget coordinates and shortcut labels, and `compare` reports which fields changed since creation or the fork point.

The tool works on drafts supplied by the client under its current activity grant. Preview uses the draft structure and leaves URLs and shortcuts inactive. Use the local custom app-view editor to save a configuration.

## Review a saved profile change

Grant **Draft edits and Request profile changes** to a client that needs to submit a profile for review. Fork the active saved profile and keep its draft revision. Call `profile_changes` with `command:"compare"`, `draft`, and `revision` to read the affected fields.

Call `profile_changes` with `command:"apply"` and the same draft and revision. Lastra opens a local review on the deck with the client, activity, and current and proposed values. Select **Approve once** to save, **Open in editor** to review without saving, or **Cancel** to decline. For an editor-only request, use `command:"open-editor"`. Both requests accept an optional `page` ID to select the affected page. The request expires after 90 seconds. A disk revision, draft, activity, connection, or grant change cancels the approval or reports a conflict.

For a standalone decision, grant **Request choices on the Lastra deck** for the activity and call `agent_choice` with `command: "request"`, a `question`, a named `target`, and two to five `choices`. Each choice has an `id`, `label`, and intended `effect`. The deck displays the agent, target and options. Lastra returns the selected ID to the requesting client. A separate reviewed action is required to make a change. Call `agent_choice` with `command: "status"` or `"cancel"` and the returned `request` ID. The request closes after 60 seconds or when the grant, session or deck becomes unavailable.

#### Switch the active activity

Grant **Request activity switches** separately. Call `profile_activity` with `{"command":"inspect"}` for the current activity and available destinations. Send `{"command":"switch","activity":"meeting","revision":"<inspection revision>"}` to request the selected profile on the local deck. The review shows both activity names and identifies a default profile that will be created on first use. It expires after one minute. A profile or activity change requires a new inspection.

Poll `status` or send `cancel` with the returned request ID. The `switched` result confirms the activity and saved selection. An `unconfirmed` result includes the activity observed after the attempt and whether Lastra could verify its saved selection. Existing activity-specific grants still apply only to the activity on which they were issued.

The tool returns a request ID. Use `command:"status"` and `request` to read its outcome. Use `command:"cancel"` to close a pending approval. To undo an applied profile revision, call `command:"backups"`, then `command:"restore"` with the saved `backup` ID and inspected `baseVersion`. Restoring a validated backup goes through the same local review. Profile history records the previous valid version.

## Search the offline catalogs

Use `search_catalog` to find an action, widget, or keyboard shortcut from the bundled catalogs. It works with the local stdio server before you grant access to the running deck. Query by intent, name, alias, or chord. Narrow the results with `kind`, `app`, `platform`, `context`, `integration`, `tag`, or `icon`.

```json
{ "kind": "shortcut", "app": "Google Docs", "query": "copy", "platform": "web", "limit": 6 }
```

Results include settings, examples, provenance, and compatibility. Shortcut results distinguish the browser edition from its Windows host and include available keymap and verification details. Pass `shortcutLanguage` as `en-US` or `it-IT` and `keyboardLayout` as `us`, `it`, or `it142` when you know the intended keymap and layout. A conditional result still depends on the matching app, provider, or active context. Reference-only results explain which variants are unavailable for assignment.

The default page size is 20 and the maximum is 40. When a response includes `nextCursor`, repeat the same filters and limit with that value in `cursor`. [Shortcut pack sources](shortcut-packs.md#offline-catalog) · [Widget settings](widgets.md) · [Action and macro settings](macros.md)

## Validate a macro composition offline

Use `compose_macro` with a supplied `profile`. An optional `edit` changes the proposed behavior of an existing page key, persistent bar key, or linked control in memory. Use `tap`, `hold`, `doubleTap`, `confirmation`, and `onBusy` in the edit’s `behavior`. Page and bar keys also accept `runVariables`. A `null` value clears an optional field. Choose `surface` as `page`, `bar`, or `control`. A page key also needs its page ID.

```json
{
  "profile": { "keys": [{ "id": "pause", "action": { "type": "delay", "ms": 100 } }] },
  "edit": {
    "target": { "surface": "page", "page": "home", "id": "pause" },
    "behavior": { "hold": { "type": "delay", "ms": 500 } }
  }
}
```

The result reports errors and warnings with paths into the supplied profile. It includes potential duplicate shortcuts among controls that can appear together and flags requirements for providers, Windows builds, app modes, and keyboards. Pass optional `environment` values to check a known sample. A valid report confirms the draft structure and supported inputs. Verify provider and foreground conditions on the deck before running a saved key.

Edit a linked key through its shared `control` definition. Parameterized calls resolve against `macros` in the supplied profile, including default arguments and values forwarded to nested calls. Expressions resolve against the supplied profile, page, and key run declarations before the tools check actions and shortcut conflicts. Missing values, type errors, and circular dependencies appear in the validation report. The tool leaves the supplied profile and saved files unchanged. [Macro editor](macros.md#reuse-a-parameterized-macro) · [Scoped variables](macros.md#calculate-values-with-scoped-variables) · [Linked controls](linked-controls.md)
