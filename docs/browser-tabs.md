# Browser tabs on the deck

Use one Chrome or Edge profile at a time on the same PC. No port is open by default.

1. In the chosen profile, open the extensions manager, enable developer mode and use **Load unpacked** on [extensions/lastra-tabs](../extensions/lastra-tabs). The package is a local Manifest V3 extension. Review its tabs permission before loading.
2. Open the HTTPS sites you need. Click **Lastra Tabs** on the browser toolbar. Select the exact sites you want to share. Reload the pairing tab if you need to refresh the list.
3. On the deck open **Apps → Browser tabs → Pair browser**. Enter the one-time code in the extension within two minutes. Keep both views open. Close the pairing tab or tap **Disconnect** to finish. To switch profiles, disconnect and repeat from that profile.

**All tabs**, **Pinned** and **Playing audio** filter the first 100 shared tabs, with active, audible and pinned tabs first. **Switch tab** activates its window. **Mute tab** changes just that tab. **Open home page** opens the selected site's HTTPS origin in a new tab, without carrying over the path, query or fragment.

## What is shared

The browser [tabs API](https://developer.chrome.com/docs/extensions/reference/api/tabs) exposes titles and addresses to the extension. Pairing is opt-in for each session. The extension sends titles, exact origins including ports, numeric tab and window identifiers, and active, pinned and audio state for selected sites. Titles themselves can contain private information. Incognito, internal pages, pending navigation and URLs containing credentials are excluded. There are no content scripts, host permissions or persistent grants.

The local WebSocket accepts extension origins on IPv4 loopback only. A random code authenticates both endpoints using separate HMAC challenges. The connection expires after an hour, on leaving the deck view, or on session change. It never reconnects automatically. The deck polls every two seconds while connected. Neither side writes tab data to disk.

## Site shortcut assessment

A browser title is insufficient to identify a web app or its editing mode. Lastra uses the tab API for the three operations above. It compares the active window and tab, navigation state, selected origin, target ID and tab state again at dispatch. A stale selection needs a fresh snapshot. Browser selection and update are separate calls and a navigation can still race an update. This version deliberately keeps page-specific keystrokes disabled. Enabling them would require verifying the active document and text focus inside each permitted page.

The automated fixture runs the pairing script over a real local WebSocket using a simulated tabs API. The Electron fixture checks filtering and action targeting. A profile in a real browser is still needed for a manual end-to-end check.
