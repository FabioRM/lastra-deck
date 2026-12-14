# Connected accounts

Open Settings → Connected accounts. Choose Slack, Outlook · Microsoft 365, Jellyfin, Twitch or YouTube Live and assign a local label. Store up to four entries per service. Use an access token issued to your own authorized client. Lastra has no token refresh flow. Remove and add the entry again when a token expires. Removing an entry deletes the local connection. Revoke the grant separately with the service when needed.

Account settings including tokens are encrypted with Electron safeStorage in the local user directory. Saving requires protected storage. Keep tokens out of profiles, labels, screenshots and support logs. The configuration backup does not include these accounts. Calendar selection makes a request with the entered token before saving.

Open the service in App views and tap a label to load it. Results clear after 90 seconds, on leaving the view or on session lock. Tap again to refresh. Account labels, selected messages and displayed metadata can be seen by anyone looking at the panel. No background polling is required.

## Slack

Use a user token for one workspace with `search:read`. Enter up to twelve comma-separated channel IDs. Leave search blank for mentions or save a Slack search query. The account line shows the identity and scopes reported by Slack. Workspace and channel links remain available if the search fails. Tap a result to open its permalink. Lastra does not post messages.

See [auth.test](https://docs.slack.dev/reference/methods/auth.test/) and [search.messages](https://docs.slack.dev/reference/methods/search.messages/).

## Microsoft 365

Use a delegated Microsoft Graph token with `Calendars.ReadBasic` or compatible read access. Select up to four of the first hundred calendars or leave the selection empty for the default calendar. Lastra checks the next seven days for the earliest active or upcoming meeting. Tap the card for a Teams link when available or Outlook. Subjects are excluded by default. Optional unread count uses `Mail.ReadBasic` and requests only the inbox count.

See [calendar list](https://learn.microsoft.com/en-us/graph/api/user-list-calendars?view=graph-rest-1.0), [calendar view](https://learn.microsoft.com/en-us/graph/api/calendar-list-calendarview?view=graph-rest-1.0) and [mail folder](https://learn.microsoft.com/en-us/graph/api/mailfolder-get?view=graph-rest-1.0).

## Twitch and YouTube Live

Configure one account per broadcaster or video. Open the corresponding App view and select a label. Chat sampling is off by default. Messages stay in memory with the account cards. Refresh by selecting the label again. **OBS preview** requests one image from the existing OBS connection. **OBS** opens scene and production controls. See [production preview options](obs.md#monitoring-chat-and-production).

For Twitch use a user token for your own channel. Lastra [validates the token](https://dev.twitch.tv/docs/authentication/validate-tokens/) before loading identity and live status. With `chat:read` and chat enabled, Lastra joins your channel for up to five seconds and shows up to eight incoming messages. It never posts chat messages. Open Mod View for moderation through Twitch. See [Twitch IRC](https://dev.twitch.tv/docs/chat/irc/).

The [streams API](https://dev.twitch.tv/docs/api/reference/streams) supplies recent markers with `user:read:broadcast` or `channel:manage:broadcast`. To create a marker, enable the option and grant `channel:manage:broadcast` or `user:edit:broadcast`. Tap **Add marker** and confirm within ten seconds. Lastra rechecks the broadcaster, permission and current stream and submits a single marker. Refresh to check the outcome before trying again.

For YouTube, enter the eleven-character video ID and an OAuth access token with `youtube.readonly`. Lastra reads [video status](https://developers.google.com/youtube/v3/docs/videos) and offers the official player, video and channel. With chat enabled and an active live chat, the view displays up to eight recent text messages from the [live chat API](https://developers.google.com/youtube/v3/live/docs/liveChatMessages/list). Requests use your API quota. If the returned polling interval has not elapsed, wait before requesting another sample.

## Jellyfin

Enter the trusted HTTPS origin of a server hosted at its root, including the port when required. Use a user access token for that server. Lastra rejects redirects. Tap a playing item to open its details. Enabling playback controls restricts the session query to controllable sessions for the authenticated user. Pause and resume require a remote-capable client and a fresh check of the session, title ID and playback state.

See the [Jellyfin session controller](https://github.com/jellyfin/jellyfin/blob/master/Jellyfin.Api/Controllers/SessionController.cs).
