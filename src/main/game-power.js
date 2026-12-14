// @ts-check
'use strict';

// Compare the complete display, not its work area. A maximised window with a taskbar or
// an extended resize frame should not switch modes. Both rectangles are in native pixels.
function coversDisplay(rect, bounds) {
  return bounds.right > bounds.left && bounds.bottom > bounds.top &&
    ['left', 'top', 'right', 'bottom'].every(edge => Math.abs(rect[edge] - bounds[edge]) <= 1);
}

function gamePowerActive(settings, foreground, fullscreen) {
  if (!settings.gamePowerSaver || !foreground?.executable || foreground.shell) return false;
  const name = foreground.executable.toLowerCase();
  const apps = settings.gamePowerApps.toLowerCase().split(',').map(item => item.trim());
  if (apps.includes('!' + name)) return false;
  return apps.includes(name) || fullscreen(foreground.windowId) === true;
}

function deckAppearance(settings, active) {
  // Keep the local application list out of the deck and leave the manual preference intact.
  const { gamePowerApps: _apps, ...rest } = settings;
  return { ...rest, powerSaver: settings.powerSaver || active, gamePowerActive: active };
}

module.exports = { coversDisplay, gamePowerActive, deckAppearance };
