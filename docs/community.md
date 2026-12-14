# Community catalog

Choose **Community catalog** in the editor. Search the offline library for a template or a Windows shortcut pack with exact executable targets. To include community items, choose up to 24 local JSON profiles, shared page files or widget manifests at once, up to 1 MiB each and 4 MiB total. Widget manifests have a tighter 64 KiB limit. Search by name or filename. A new selection replaces the file list. Closing the catalog clears it.

Select a result and expand each page to inspect the proposed actions. Check any missing OBS scenes, weather setup and workspace IDs. Lastra looks for matching application windows only during review. An undetected app may still be installed. Check launch targets, links, accounts and permissions yourself. Use **Add pages to draft** to add the entire selection as a single undoable edit. Review and save the draft separately.

A shared shortcut pack is a profile containing one or more shortcut pages. Existing application bindings take precedence on collision. Only regular pages are copied. Lastra resolves linked keys into standalone actions and keeps your own persistent bar and settings. Use profile import for full replacements and encrypted files. Widget capabilities are checked again by the isolated provider at acceptance. Use Page builder to customize widget defaults.

## Publisher signatures

Unsigned files show a warning. A publisher can wrap a supported document in JSON with exactly four fields.

| Field | Contents |
| --- | --- |
| format | `lastra-community-v1` |
| payload | The original document as a JSON string |
| publicKey | Ed25519 public key, raw 32 bytes as lowercase hex |
| signature | Ed25519 signature, raw 64 bytes as lowercase hex |

Sign the UTF-8 bytes of `lastra-community-v1`, one LF byte and the exact payload string. Lastra rejects invalid signatures. Compare the displayed SHA-256 digest of the raw public key with a fingerprint obtained independently from the publisher. Anyone can sign a file with their own key. Lastra has no publisher directory and grants no extra permissions based on a signature.
