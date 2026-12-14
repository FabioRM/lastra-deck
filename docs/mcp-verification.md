# Verify the Lastra MCP connection

Run the test client from the Lastra repository with Node.js 20 or later. It starts the bundled stdio server, negotiates the requested MCP revision, follows every discovery cursor and measures a fixed set of read calls. It reports discovery counts, enabled tools and elapsed millisecond percentiles. A cold catalog lookup is included in each report.

```powershell
node scripts/mcp-check.js --rounds 30
node scripts/mcp-check.js --protocol 2025-03-26 --rounds 30
node scripts/mcp-check.js --protocol 2024-11-05 --rounds 30
```

For a live check, enable local Agent access, select the target activity, and issue a separate **Provider availability** grant for the test client. Set `LASTRA_AGENT_CREDENTIAL` in the environment of the shell running the test without displaying it. Leave Windows unlocked and Lastra running on the deck.

```powershell
node scripts/mcp-check.js --live --rounds 30
```

The live report measures the connection and the provider read when granted. A missing connection produces `ok: false` and exits with status 1. The offline check ignores a shell credential. The report omits the credential, profile contents, action payloads and provider readings. Open two shells with distinct grants to compare clients or run the automated Windows fixture.

If discovery works and the connection is unavailable, check **Lastra → Settings → System → Agent access**, the current activity, and the Windows session. Reconnect after resuming access or restarting Lastra. Issue a fresh grant if the previous grant was revoked or copied under a different Windows user. After reconnecting, subscribe again and reread any snapshot with an expired cursor. When a legacy client expects JSON text, match its negotiated protocol revision and rerun the offline check after an upgrade.

For a matched panel measurement, hold the display, activity, providers, and physical tap sequence fixed across two runs. Run the live check during the second measurement and compare the Lastra resource samples and tap-to-feedback timings with the baseline. The test client’s timings include stdio and local pipe round trips. The panel recorder measures the separate input and renderer costs. [Panel measurement procedure](panel-measurement.md)

In 30 requests against an isolated Windows Electron instance, the 95th percentiles were 1.13 ms for `connection` and 0.67 ms for `provider_status`. The same instance completed the workflow below through the local deck approval windows and restored the disposable profile.

## Compare MCP reads on the physical XENEON EDGE

On Windows run `npm run check:mcp-panel` from the working tree with the panel connected. Leave the display and power settings unchanged and avoid touching the deck for about 140 seconds. The check creates a separate temporary Electron profile, locks its test page and creates a three-minute, provider-only grant. It starts the real stdio server with that grant, warms both tools, and keeps the connection open during both phases. The check grants no access to the normal profile. It removes its access file on shutdown.

Both 60-second phases use the same visible key on the panel. Chromium injects a 65 ms touch every two seconds into the test renderer. The action waits 80 ms. In the second phase each touch coincides with one `connection` request followed by one `provider_status` request. The script checks placement, timing, one request and one execution per contact, outcomes, sample counts and matched settings. A failure invalidates the pair. Save the aggregate `MCP_PANEL_RESULT` line to compare different revisions.

The outcome interval includes the synthetic press, the action and the renderer round trip. Electron CPU and working set measure the Lastra instance under test, excluding the separate stdio server process. This measures the marginal cost of reads with a connected client. Hardware digitizer latency, application focus and command delivery to another app require the [physical touch procedure](panel-measurement.md).

### Windows sample on 14 December 2026

Lastra 2.10.0 development tree, XENEON EDGE 2560 × 720 landscape, 100% scale, 8 × 3 grid, one configured key and no widgets. Power saver was off. The managed hardware provider was on and media was idle. All 60 requests completed exactly once.

| Phase | Tap outcome p50 | Tap outcome p95 | Mean Electron CPU | Mean working set | Key redraw frames |
| --- | ---: | ---: | ---: | ---: | ---: |
| Connected, no reads | 171.90 ms | 198.20 ms | 0.41% | 626.68 MiB | 191 |
| Two reads per tap | 169.90 ms | 197.20 ms | 0.39% | 576.02 MiB | 192 |

Over 30 calls per tool the p50 and p95 were 0.78 and 3.36 ms for `connection`, 0.58 and 0.88 ms for `provider_status`. The control had 29 CPU samples and the second phase had 30. The second phase recorded nine extra IPF packets and one fewer CPU/RAM and audio read. The differences include normal sampling variation and process warm-up. This pair showed no clear added deck latency. Repeat across sessions before attributing changes in CPU or memory to MCP.

## Exercise draft, preview, action and rollback

Use a disposable activity profile and a grant for **Deck layout**, **Draft edits**, **Request profile changes**, and **Request saved key actions**. The example adds a delay-only key to a new page so there is no application to launch or input to send. The visual preview, profile comparison, and action request each use their own exact revision.

1. Call `profile_draft` with `{"command":"create","source":"active"}`. Keep the returned draft ID and revision.
2. Use `profile_draft` again with `command:"edit"`, `draft`, the returned `revision`, and these two edits in a single batch. If `mcp-smoke` already exists, choose a new page ID and use it throughout.

   ```json
   [
     { "op": "add-page", "id": "mcp-smoke", "name": "MCP smoke test" },
     { "op": "set-key", "surface": "mcp-smoke", "slot": 0, "key": {
       "id": "sample-delay", "label": "Sample delay", "action": { "type": "delay", "ms": 100 }
     } }
   ]
   ```

3. Call `preview_draft` with `draft`, the new `revision`, `page:"mcp-smoke"`, and `compareCurrent:true`. Review the preview and call `profile_changes` with `command:"compare"` and the same draft revision.
4. Call `profile_changes` with `command:"apply"` and the same draft revision. Approve once on the deck and poll `command:"status"` with the returned `request` until the save is confirmed. Note `baseVersion` for the change and the time of the approval so you can identify the backup.
5. On the deck open **Deck Keys → Pages → MCP smoke test**. Call `profile_layout` to obtain the active page and revision and `profile_snapshot` to confirm the saved key. Send `registered_action` with `command:"run"`, the active `page`, `id:"sample-delay"`, `gesture:"tap"`, the active `revision`, and a unique `idempotencyKey`. Approve once and poll `command:"status"` with the action request ID.
6. Call `profile_changes` with `command:"backups"`. Choose the backup saved immediately before the apply and retain the current `baseVersion` from the backups response. Call `profile_changes` with `command:"restore"`, `backup`, and that current `baseVersion`. Approve once, poll the request, and check that `mcp-smoke` is gone from `profile_snapshot`.

The automated suite covers grant separation, unsafe or stale requests, disconnected providers, cancellation, subscription cursor expiry, offline malformed drafts, and concurrent Windows connections. Run `npm test` for the full suite, or `node --test test/mcp-check.test.js test/mcp-local.test.js` for the connection and test-client fixtures. [Agent access and setup](agent-access.md)
