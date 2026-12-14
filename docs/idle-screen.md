# Idle screen

In the profile editor, open **Appearance → Idle screen after** and choose a timeout. The setting is off by default and applies to the deck across activities.

The idle screen shows the current time and date. It also shows your timers and stopwatches, an active production countdown or rundown segment, OBS streaming and recording status when observed, and the deck’s view-only status. The rundown shows the segment number and remaining time without its name.

Tap anywhere on the idle screen to wake the deck. **Enter**, **Space** and **Escape** also wake it from a keyboard. The wake gesture ends at the idle screen. Use a second gesture to select a key or change views.

An open deck dialog or held control postpones entry to the idle screen. Hiding the deck with **Reveal desktop** clears the overlay. When you restore Lastra, the inactivity timer restarts. Both touch and keyboard wake retain the current view and do not invoke a deck command.

## Windows session and night dimming

The local deck shows a full-screen cover while Windows is locked or suspended. Lastra cancels held inputs and pending confirmations on the deck, suspends embedded web content, and restores the current view after Windows unlocks. A release from a range control held across the lock is discarded.

Use **Night dimming** under **Lastra → Settings → Display** to set the deck interface to 80%, 55%, or 35% brightness. **Off** is the default. The setting uses software dimming and preserves the monitor’s hardware brightness setting.

For an automatic schedule choose **Settings → Deck behavior → Set night hours**. Start and end are local hours, including intervals across midnight. Lastra uses the lower of the scheduled level and the existing software level on the deck and [paired screens](companion.md). Locking Windows clears their controls and invalidates pending presses. They reconnect after unlock.

The optional hardware checkbox can also lower the verified XENEON EDGE backlight. Lastra reads the panel before changing it, verifies the result, and remembers the previous level across restarts. At the end of the interval or when disabled, it restores that level only if the display identity and nighttime brightness still match. Changes wait for an available, unlocked session. If Lastra is closed at the end of the interval, restoration waits until it next runs. For a manual adjustment see [Hardware backlight](#hardware-backlight).

## Reduce CPU and GPU usage

Turn on **Settings → Display → Clock and idle → Reduce CPU and GPU usage** to cap the six habitats and the Deck pet at 20 fps and about 600,000 rendered pixels. The deck uses fixed scenery shadows in place of dynamic habitat shadows, disables pet shadows and ambient occlusion, and pauses the weather animation in Feeds. Weather readings continue to update. The first change of shadow mode can take a few seconds while the graphics driver prepares shaders.

While the deck is hidden, locked or covered by the idle screen, this option also pauses Feeds, OBS previews and timer displays, Apps data providers, audio meters and mixer polling. They refresh when the deck returns. Running timers, audio playback and recordings continue.

The option starts off. Switching it off restores the saved rendering settings for each view.

## Automatic game saver

On Windows, enable **Settings → Display → Clock and idle → Save power during fullscreen apps and games**. It starts off. Lastra checks the foreground window against the complete rectangle of its monitor, allowing one pixel of rounding per edge. A maximised app that leaves the taskbar visible keeps normal rates.

Enter comma-separated filenames under **Games and exceptions**. For example, `racer.exe, Game Two.exe, !player.exe` enables saving for the two games even in a window and exempts the player from automatic savings. Names ignore case. An exception takes precedence over an inclusion. The manual **Reduce CPU and GPU usage** switch remains independent.

The **Game saver** badge appears while the foreground rule applies. Lastra uses the rendering limits above, reduces repaint frequency for telemetry widgets, polls visible media widgets every three seconds, pauses hidden feeds and closes temporary web embeds. Reopen an embed after leaving the game. Keys, audio, microphone controls and sensor sampling keep their normal timing. Switching to another app or closing the game restores the saved settings.

On 14 December 2026 the XENEON EDGE diagnostic replayed 24 one-second samples through four widgets. Three consecutive eight-sample intervals produced 8, 4 and 8 dashboard redraws with automatic saving inactive, active and inactive again. The test switched the renderer mode using a fixture. Foreground detection used a separate Win32 check. Exclusive fullscreen and physical touch compatibility remain part of the game input checks.

## Hardware backlight

In **Deck Keys → Tools → Display backlight**, Lastra reads the XENEON EDGE’s brightness through Windows DDC/CI. Choose a percentage and select **Apply**. Lastra checks that the display and brightness still match the reading, then verifies the new value. Use **Read brightness** if you adjust the monitor elsewhere or leave the dialog open for over a minute. View-only mode permits reading the level.

The physical control requires a selected XENEON EDGE with an identifiable Windows monitor interface and working DDC/CI. The available cabling and display configuration determine whether Windows can reach it. Software dimming remains available if Windows cannot read the hardware level.
