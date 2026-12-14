# Web embeds

Open **Apps → Web embeds** and select **Edit web embeds**. Add approved HTTPS pages to `web-embeds.json`, then save the file. A Spotify link opens the official Spotify Embed route.

```json
{
  "version": 1,
  "embeds": [
    { "id": "dashboard", "name": "Dashboard", "kind": "web", "url": "https://example.com/dashboard" },
    { "id": "playlist", "name": "Spotify playlist", "kind": "spotify", "url": "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M" }
  ]
}
```

## YouTube widget

In the same file, give a YouTube entry an ID from `youtube-1` through `youtube-24`. For example, add this object to the `embeds` array.

```json
{ "id": "youtube-1", "name": "YouTube player demo", "kind": "youtube", "url": "https://www.youtube.com/watch?v=M7lc1UVf-VE" }
```

Add the YouTube widget to a page, app view or the persistent bar and choose the matching number. The profile stores only that number. The widget reads local settings on becoming visible. Tap the play button to open the [official player](https://developers.google.com/youtube/player_parameters) for a video, live link or playlist. Playback starts from the player controls. The header reports play and pause events. **Watch on YouTube** stays available for sign-in, age or embedding restrictions. Closing the window stops playback.

Only video and playlist IDs are carried over from a supported link. The player receives the [desktop application identifier](https://developers.google.com/youtube/terms/required-minimum-functionality) as its referrer. No YouTube requests are made during editing or preview.

## Isolation

**Open embed** uses a window on the deck with its own temporary browser session. Lastra restricts navigation to the configured HTTPS origin, blocks pop-ups, permissions and downloads, and closes the remote renderer with the window. The remote page has no access to Lastra's controls or data. Pages that disallow embedding show the browser fallback.

Use **Open in browser** for sign-in, unsupported playback, or links that leave the approved origin. Spotify controls and playback depend on the provider and account. [Spotify Embeds](https://developer.spotify.com/documentation/embeds)
