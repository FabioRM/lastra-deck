# Agent project inventory

In the Lastra tray, issue a client grant for **Project and development inventory** while the intended activity is active. `project_inventory` reads configured desktop Projects and pinned Windows Terminal commands for that activity grant. It reports the source status and sample time along with configured destination types, associated commands, active elapsed time, and the last exit result.

```json
{
  "section": "all",
  "limit": 16
}
```

Use `section` to list `projects`, `commands`, or both with `all`. Pass a project alias as `project` to filter the listing. Continue a partial result using `nextCursor` with the same options. If the inventory changes, start a fresh listing. Aliases are specific to the client, activity, and Lastra session.

Pass `metadata: true` when you need the configured display labels. Lastra removes paths and links from labels. The command records carry status, exit code, duration in milliseconds and an indication of whether a log is available in the local Terminal view. Folder locations, command lines, URLs and log contents stay in the desktop app. Use the normal Apps view to open destinations and run or stop configured commands. [Configure Projects](projects.md) · [Configure Windows Terminal commands](app-views.md#windows-terminal-and-shells)

## Development views and reviewed operations

Issue **Development provider status** in the intended activity. This is separate from project inventory. Project-restricted clients cannot use it. Call `development_view` for one configured source at a time. Follow `nextOffset` as `offset` when present. Source display labels are shared with this grant.

| Source | Available information and operations |
| --- | --- |
| `terminal` | Local Windows Terminal profiles and captured command logs. Open a profile or request a reviewed excerpt. |
| `wsl` | Installed distributions, running state and WSL version. Open the distribution in Terminal. |
| `docker` | Local context, containers, Compose projects and services. Include a target in a second read for health, local ports and resource readings. |
| `vscode` | Tasks and reported results from the VS Code extension. |
| `github-checks` | Configured workflow results, timestamps and stale status. GitHub Actions settings are never changed. |
| `kubernetes` | Pod and deployment status from the selected cluster view. |
| `syncthing` | Configured folders, transfer progress and device availability. |

Provider visibility and configuration rules apply. Open GitHub checks or Kubernetes on the panel for those readings. No command line, log or Terminal directory is included in discovery. For builds, tests and servers, use the registered command workflow below.

**Request development actions and selected output** adds `development_request`. Use a target and one of its advertised actions. For example, after listing Terminal profiles, replace the target below with the returned alias.

```json
{"command":"request","source":"terminal","action":"open","target":"0123456789abcdef01234567","idempotencyKey":"open-console-01"}
```

Ask for `status` with the returned request ID or `cancel` before dispatch. Lastra remembers the last 128 requests in this session. Repeating the same key returns the existing status. Each action needs approval on the deck. Check the target there. Docker start, stop and restart also require locally enabled controls for the same context. An accepted launch means the provider accepted the request. Refresh the view to check the outcome before retrying an unconfirmed command.

The `output` action previews a maximum of 4096 characters from the captured Terminal run or Docker log tail. It filters some common token formats. Read the entire excerpt for sensitive data before approving. Only the requesting client receives the approved excerpt, on one status read. The request expires after 60 seconds. History omits the output.

## Request a registered command

Grant **Project and development inventory and Request registered project commands** while the intended activity is active. A configured command needs an absolute path to a local Windows `.exe` and an existing local working directory. The inventory returns a revision for commands eligible for local review.

Call `project_command` with `command: "run"`, the command alias as `id`, its current `revision` and a unique `idempotencyKey` of 8–64 letters, digits, hyphens or underscores. Lastra shows the exact executable, arguments, working directory, timeout and output setting on the deck. The command starts after local approval while the registered definition and target still match.

The returned request ID is specific to the requesting client and activity. Use `command: "status"` with that ID as `request` to read elapsed time and the exit outcome, or `command: "cancel"` to close a pending review or ask Windows to stop the direct child that request started. Windows exit confirms a stop or timeout. Local Terminal commands continue to use the deck controls. Read captured output through **Open log** on the deck.

**Apps → Action history** records the client ID prefix, command alias, time, and outcome when each request ends. An exit code of zero is successful. A nonzero exit, timeout, or launch error is failed. A declined, expired, withdrawn, or interrupted request is cancelled. Executable paths, arguments, log contents, and exit codes stay out of Action history.
