# Review individual terminal requests on the deck

This optional Windows adapter uses the existing local Lastra agent pipe. It supports the [Claude Code permission hook](https://code.claude.com/docs/en/hooks#permissionrequest) for Bash, Edit and Write and the [Codex permission hook](https://developers.openai.com/codex/hooks/) for Bash and apply_patch. The client must implement this hook. The adapter does not attach to an existing approval, operate a terminal window or change the client's rules.

## Opt in for a trusted local project

1. Keep Lastra running and visible. In **System → Agent access**, grant **Review a terminal permission** to a dedicated local hook in the desired activity. Provide its Windows-protected credential only in the trusted hook environment as `LASTRA_PERMISSION_CREDENTIAL`. Keep credentials out of the repository, command line and hook JSON. A process that can read this credential can present a request. Check the client ID on every review.
2. Use a reviewed checkout and Node.js with the repository dependencies installed. In the client's hook settings add one command hook for `PermissionRequest` with a 55-second timeout. For Claude Code, use the matcher `Bash|Edit|Write` and the command `node "C:/Projects/lastra-deck/extensions/lastra-agent-review/hook.js" --claude`. For Codex use `Bash|apply_patch` and the same command with `--codex`. Adjust the absolute path for the installation. Keep the existing hooks. Review changes in the client before enabling them.
3. For an optional Claude Code single-choice prompt, grant **Request choices on the Lastra deck** separately. Give that credential to the hook as `LASTRA_QUESTION_CREDENTIAL`. Register the Claude command for `PreToolUse` with the exact matcher `AskUserQuestion`. The client must supply one question with two to five named options. Multiple selections, previews and missing descriptions stay in Claude Code. The generic `agent_choice` operation remains available to both clients.
4. Check the session, working directory, tool and entire JSON payload. These are reported by the calling client. File replacements, patches and command arguments may contain private information. Use the original terminal when the intended effects are unclear. Lastra cannot predict every file or service a script will reach. **Deny** refuses one request. To allow one, hold for 1.4 seconds and release inside the button. A plain click cannot grant it.
5. Cancel, switch activities, lock Windows or wait about 42 seconds to leave the decision to the client. A lost connection, an unrecognized tool, a payload over 12,000 characters or a second simultaneous request yields no hook decision. Lastra sends no stored permission rules. It keeps the review payload in memory and records only generic decision metadata in Action history.
6. Revoke the grant, remove the optional hook entries and clear the corresponding credentials to disconnect. The normal read-only session monitor works without these hooks.

## Usage windows

The [Claude status line](https://code.claude.com/docs/en/statusline) supplies five-hour and seven-day windows where available. With a configured local Codex app server and at least one linked thread, the Codex view requests [account rate limits](https://developers.openai.com/codex/app-server/) alongside the thread status on the next refresh. The cards show reported percentages, lengths and reset times. Missing windows remain absent. No account balances or raw responses are stored.

## Verification

Run `node --test test/mcp-terminal-permissions.test.js test/agent-sessions.test.js test/app-view-claude.test.js` for synthetic client events and `npm run check:electron` for an isolated review window. These tests never register hooks, use a real grant or execute the displayed request.
