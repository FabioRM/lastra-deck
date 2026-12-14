# Phones and tablets

On the PC, open **Settings → Deck behavior → Manage devices**. Select the private IPv4 address for a trusted local network and choose **Start HTTPS**. The listener uses one address and TCP port 38457. Use 127.0.0.1 to try it on this PC. Lastra starts offline after every restart. Use **Stop HTTPS** to disconnect everyone immediately. Keep this service off public networks and do not forward its port.

1. Open the displayed HTTPS address in the phone or tablet browser. Verify the SHA-256 certificate fingerprint against the editor before pairing. If the certificate cannot be verified or the fingerprints differ, stop.
2. On the PC, check the active profile, name the device, choose two to six columns and grant only the controls it needs. Review any local timer completion rules before granting timer control.
3. Choose **Create pairing code** and enter its ten digits on the device. Each code works once for two minutes with up to five attempts. Closing the dialog cancels the invitation. Select **Refresh** to see paired devices.
4. Choose a page on each screen. Small phones reduce the column count to fit. The built-in media page follows playback and volume permissions. Saved pages without app bindings can also contribute single-tap media and timer buttons. The phone receives page names and button labels. Macros, keyboard shortcuts, holds, confirmed actions by default, timer deletion and app launches are excluded.

The editor manages up to eight pairings. Each is tied to the active profile at pairing time. Switch back to that profile to resume. **Disable** keeps the saved layout and pairing. **Revoke** removes the pairing after a second click. Revoking or changing a device disconnects its live view. A Windows lock or suspend clears connected screens and rejects presses until the session resumes. A disconnected page blanks itself after six seconds without updates when the browser is running.

Pairings expire after 30 days. Revoke expired entries before pairing again. The browser stores a [secure, HTTP-only host cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie), while the PC keeps a digest in `companion-devices.json`. Changing addresses or clearing browser data can require pairing again. Avoid sharing the same IP address with other HTTPS services because cookies are shared across ports.

## Exchange a photo or file

Open **Manage devices**, check the paired device and activity, enable **File transfers** for that device and
save the change. Existing pairings retain their original permissions. There is one transfer at a time,
limited to 16 MiB and two minutes, including file selection. The HTTPS service must be running.

- To send to the phone, choose **Send a file** next to its name. Pick one file on the PC. The phone
  shows the file name and size. Tap **Download** once. If interrupted, start a fresh transfer.
- To receive from the phone, choose **Receive a file** on the PC. Select a file in the phone browser
  and tap **Send to PC**. Choose **Refresh** on the PC, check the name and size and choose
  **Save received file**. Use a new name with the original extension. Existing files are never replaced.
- Choose **Discard transfer** to clear a pending exchange. A lock, activity switch, revocation or
  server stop also clears it. Once bytes have been delivered, a downloaded copy belongs to the recipient.

Lastra holds the pending file in memory. It does not expose a directory or open the received file.
Accept only files you expect from a trusted device. Supported extensions are PNG, JPEG, JPG, GIF,
WebP, HEIC, AVIF, PDF, TXT, CSV, MP3, WAV, M4A, MP4, MOV, WebM, DOCX, XLSX, PPTX, ODT and ODS.
The extension check cannot establish what the file contains.

### Calls and messages

Keep phone history in Windows Phone Link. The existing Phone Link shortcut pack works in the
foreground app. The companion does not import conversations, contacts or call logs. The Windows
[calling setup](https://support.microsoft.com/en-us/windows/apps/phonelink/setting-up-calls-in-the-phone-link)
and [message setup](https://support.microsoft.com/en-gb/windows/apps/phonelink/setting-up-messages-in-the-phone-link)
use separate device permissions. Pairing Lastra over HTTPS does not supply these permissions.
Reading the UI would also copy private conversation text into a second process and depend on
which conversation was selected. This is why the pilot keeps both histories outside Lastra.

## Two Windows PCs and a standalone panel

A Windows mini PC can own the XENEON EDGE and run its own Lastra profile, even while the main computer is off. Connect the display and touch cable to the mini PC. Use the normal local deck for local tasks. Pair the second computer only to delegate selected controls.

1. On the destination PC start HTTPS, review the profile and issue a device code as above. Enable **Confirm each command on this PC** to approve each press locally. This also makes eligible single-tap media and timer keys that require confirmation available. The recipient must be able to see the approval dialog. Cancelling or waiting 20 seconds refuses the request.
2. On the mini PC open **Manage devices → Another Lastra PC**, copy the destination IPv4 address, SHA-256 certificate fingerprint and code directly from the destination editor and choose **Pair PC**. The client verifies the certificate before sending the code. It stores one pairing in protected local storage.
3. Choose **Apps → Another Lastra PC**. Check the IP on each key. The remote deck shows only compatible controls. A completed command reports the destination's acknowledgement. If the reply is lost, check the destination before trying again. Lastra never retries a press automatically.
4. Leaving this view stops remote reads. While open, it checks for recovery every ten seconds offline and updates every three seconds online. The local profile works independently of the link. Start HTTPS again on the destination after restarting Lastra. Pair again if its address or certificate changes.
5. **Forget this PC** clears the local pairing. Revoke the grant separately on the destination to invalidate the credential.

The integration tests exercise separate host and client instances over loopback HTTPS and simulate lock, revocation and approval. A second physical PC is not required for those tests. The standalone host described here uses Windows, with no Raspberry Pi build.

## Certificates

On Windows the default is a self-signed certificate for the selected IP, generated in memory and saved using Electron protected storage. Lastra installs no trusted root. Changing addresses or renewing the certificate changes the fingerprint. For devices that require a trusted chain, supply a certificate with the selected IP in its subject alternative names, plus the matching private key, as `companion-cert.pem` and `companion-key.pem` in the Lastra user data folder. Protect the private key with file permissions. Restart HTTPS after replacing either file.

The [HTTPS server](https://nodejs.org/api/https.html) checks the selected host and port and requires a matching [Origin](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Origin) for requests that pair, fetch the control view or perform a command. No cloud account is used.
