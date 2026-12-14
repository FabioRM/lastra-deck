# Share a Lastra layout or theme

Use **Export profile** or the page export command. Check **Portable file with embedded images and selected clips** to save one `.lastrashare` file. The regular JSON export is still available.

* Use the Image library to embed linked key images before sharing. The portable option is disabled when export would omit a linked image.
* If the profile plays sound files, select the listed clips in the Windows file picker. Choose one file for each distinct filename. Duplicate references share one copy. Resolve conflicting names first. Lastra reads only the files chosen for this export.
* Leave both passphrase fields empty for a readable file. To encrypt, enter the same 12–256 character passphrase twice. Use an unpredictable phrase and share it separately. Lastra cannot recover a lost phrase.
* The combined JSON including encoded audio is limited to 32 MiB before encryption. The existing 16 MiB profile exchange limit still applies to the layout. Up to 64 audio files are supported.

Use **Settings → Display → Export theme** for colours, text size, contrast, key geometry and styling. This does not include application settings, account details, power saving or the idle timer.

## Open a file

Choose **Import** and select the file. Enter the phrase when prompted. Inspect the actions, providers and dependencies. A page is added to the draft, a profile replaces the draft and a theme changes the active appearance as soon as you confirm. Save a changed draft to use it on the deck. Cancel closes the preview without installing any clips.

Sound playback uses the Windows soundboard. Confirming an import stores clips under the Lastra data directory in `shared-clips` with SHA-256 filenames. Identical audio is reused. Undoing a profile edit leaves these files available to other profiles. The bundle includes no programs, workspace definitions or account credentials. Configure required programs and providers separately. Review command arguments and typed text before sharing or applying a profile.

## File format

Version 1 uses the existing Lastra exchange document plus a map of audio bytes, or a theme allowlist. The optional encrypted envelope uses scrypt with a random 16-byte salt, N 32768, r 8 and p 1 to derive a 32-byte key. AES-256-GCM uses a fresh 12-byte nonce and authenticates the format identifier. The encrypted content must pass authentication before parsing. This format does not establish a publisher identity.

## Offline MCP exchange

The `profile_exchange` tool works with supplied data. It cannot browse local files, decrypt portable bundles, install content or apply a profile. Its default response is a review with grid sizes, action counts, dependencies, embedded image digests, external clips and conversion issues. Use `export: true` to also receive a JSON exchange bundle for review in Lastra. The agent transport has a 256 KiB frame limit. Use the editor for larger inputs or outputs.

| Source | Parameters and behavior |
| --- | --- |
| `catalog` | Lists bundled templates and eligible Windows starter packs. |
| `template` | Pass `id` and optionally `page`. Requirements accompany the preview. |
| `pack` | Pass `id` and optionally `grid` with integer `cols` and `rows`. The converted hotkeys retain foreground and mode guards. Unsupported entries are listed. |
| `lastra` | Pass an exchange object or profile as `data`. Supply `page` to materialize a standalone page. |
| `powertoys` | Pass reviewed YAML as `yaml`. For ambiguous rows, supply a [digest-bound review](powertoys-shortcut-exchange.md). Background and global targets remain excluded. Unmapped alternatives are reported. An ordered sequence is omitted if any step cannot be mapped. |
| `streamDeck` | Pass the selected archive contents as `base64`. Review the page IDs, issues and overflow. Supply `windowsSource: true` only for Windows exports and a `selection` array of objects with `id` and optional foreground executable `match`. |

For example, the following arguments return the first-party Work template for local review.

```json
{"source":"template","id":"work","export":true}
```
