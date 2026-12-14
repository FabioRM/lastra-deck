# Agent activity on the deck

Enable local agent access from the Lastra tray. Choose **Grant access → Publish agent run activity** while the activity profile you want is selected. Connect the MCP client using the grant copied by Lastra. On the deck, open **Apps → Agent activity**. Use the app view’s pin to put Agent activity near the top of Apps.

Call `agent_run` with a run ID unique to that client and a positive revision. Send a greater revision for each change or heartbeat. Retrying an identical revision returns the original acknowledgement and expiry. The summary is required. Project, step, and percentage are optional. Use a wait reason for `waiting`.

```json
{
  "command": "publish",
  "run": "package-build",
  "revision": 2,
  "state": "waiting",
  "summary": "Check the desktop build",
  "project": "Lastra",
  "step": "Review the packaging output",
  "waitReason": "Waiting for local review",
  "progress": 75
}
```

Use `completed` or `failed` to finish the run. Use `{"command":"withdraw","run":"package-build","revision":2}` with the latest revision to remove its card. Each card shows the publishing agent, its latest reported status, and the last update time. The deck user can pin individual cards for this Lastra session. Pinned cards appear first and follow the same expiry rules.

Running and waiting cards expire after two minutes without an update. Completed and failed cards expire after ten minutes. Lastra keeps at most four entries per agent and twelve in total. Windows lock, suspend, and pausing or disabling agent access clear the cards. Revoking a grant removes that agent’s cards. The grant covers only its assigned activity and gives the agent no access to other agents’ cards.

Treat the card as a report from the agent. Lastra displays the submitted fields as plain text and records the operation and result in Action history. An optional `request` displays the latest request in up to 140 characters. Use a short description without confidential details. An optional `linkId` points to a locally named session in the same activity. A tap checks the run revision again. Agents cannot submit URLs, paths or attachments or open the link themselves.

## Codex and Claude sessions

Use **Apps → Codex → Edit saved sessions** or the same button under **Agent activity**. Save up to eight entries in `agent-sessions.json`. The ID must be unique. The activity is `main`, `work`, `meeting`, `gaming` or `streaming`. Replace the example values with your own saved destinations.

```json
{
  "version": 1,
  "port": 4500,
  "sessions": [
    {
      "id": "review",
      "activity": "work",
      "name": "Build review",
      "project": "Example",
      "directory": "D:\\Projects\\Example",
      "url": "https://example.org/reviews/123",
      "threadId": "your-local-thread-id"
    }
  ]
}
```

A thread ID, an existing local Windows project folder or a saved HTTPS link is enough. Omit unused properties. Links can point to a session, repository, draft or log and must omit credentials, fragments and query strings. The deck shows the saved name and host before you tap. Include `"linkId":"review"` in an agent report to display that shortcut on its card.

For live status, configure the port of the local Codex App Server managing the listed threads. Lastra connects only to IPv4 loopback while the view is open and never starts a server. The [Codex App Server guide](https://developers.openai.com/codex/app-server/) describes the experimental WebSocket transport, initialization, `thread/read` and `thread/turns/list`. Lastra reads runtime state and, for inactive threads, the most recent turn status with items omitted. It does not resume a thread, answer requests or display the transcript. A missing server shows Offline. Older servers without turn metadata may show Idle or Unknown. Remove the port and thread IDs to use saved links alone.

**Agent activity** also includes live sessions and saved chat links from the existing Claude integration. Use **Focus terminal** for a matched Windows Terminal session. Local cards can be used without granting an MCP client access. Only the reported runs support pinning and automatic removal based on their reporting deadline.
