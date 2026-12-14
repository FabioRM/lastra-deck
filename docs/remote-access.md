# Remote access on Windows

Open **Apps → Remote access** manually. The view refreshes every 15 seconds while displayed.
Closing it stops polling. Install, pair and reconnect in the corresponding applications.
Lastra does not start either service.

## Tailscale

Lastra reads the standard Windows installation's local status and shows only the connection
state. It does not show the peer list or addresses. **Disconnect** asks for a local confirmation,
checks the same device again and runs [tailscale down](https://tailscale.com/docs/reference/tailscale-cli).
This can end your access to the computer. Do not rely on that connection to reconnect remotely.
The device remains paired. A policy that prevents disconnection can also block this command.

## Sunshine

For the default Windows installation, Lastra checks for a running Sunshine process and reads
the last 256 KiB of `%ProgramFiles%\Sunshine\config\sunshine.log`. It matches
[client events](https://github.com/LizardByte/Sunshine/blob/master/src/stream.cpp) from the current
process with the Windows [capture size and virtual desktop offset](https://github.com/LizardByte/Sunshine/blob/master/src/platform/windows/display_base.cpp).
A monitor label appears only for one matching physical display. Multiple clients, rotation,
log truncation, changed logging formats or a missing connection event can make the observation
incomplete. Treat this as a recent log observation. Use Sunshine itself to verify an ambiguous state.

The status works without a password. To enable **Disconnect**, open **Settings → Connected accounts**,
choose Sunshine and enter the local web UI username, password and verified SHA-256 fingerprint
of its server certificate. Use the certificate viewer for your trusted Sunshine installation
and copy all 32 hexadecimal pairs separated by colons. Remove the entry to disable the control.
Lastra stores one protected local account and connects only to the loopback host on port 47990.
A changed certificate requires checking its replacement and registering the account again.

**Save your work first.** Sunshine's [close command](https://github.com/LizardByte/Sunshine/blob/master/src/confighttp.cpp)
ends the hosted application and can affect all its clients. The dialog defaults to Cancel.
After approval Lastra checks the session again, obtains a CSRF token from the local service,
and sends one close request. This requires a Sunshine version supporting both endpoints.
The response acknowledges submission. Wait for the next status reading to verify the result.

The automated tests use synthetic capture records, a local TLS test server and a simulated VPN.
They do not close a real stream or disconnect a network.
