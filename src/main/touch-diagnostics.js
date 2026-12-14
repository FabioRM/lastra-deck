// @ts-check
'use strict';

const path = require('node:path');
const { execFile } = require('node:child_process');
const { findEdgeDisplay } = require('./display');
const { readTouchDevices } = require('./touch-win32');

function sameBounds(a, b) {
  return a && b && ['x', 'y', 'width', 'height'].every((key) => Math.abs(a[key] - b[key]) <= 2);
}

const identity = text=>text;

function describeBounds({ x, y, width, height },t) {
  return `${width}×${height} px, ${t('origin')} (${x}, ${y})`;
}

function summarizeTouch(devices, displays, edgeId, t = identity) {
  const edge = displays.find(({ id }) => id === edgeId);
  const layout = edge ? `XENEON EDGE · ${describeBounds(edge.physical,t)} · ${edge.dpi} DPI` : t('XENEON EDGE not detected');
  if (!devices.length) return { message: t('No touchscreen detected'), detail: layout };

  let edgeMapped = false;
  const description = devices.map((device) => {
    const target = device.mappedBounds ?? device.monitorBounds;
    const display = displays.find(({ physical }) => sameBounds(physical, target));
    if (edge && display?.id === edge.id && sameBounds(edge.physical, device.mappedBounds)) edgeMapped = true;
    const name = display?.label || device.monitorName || t('Unknown monitor');
    const bounds = target ? ` · ${describeBounds(target,t)}` : '';
    const dpi = display ? ` · ${display.dpi} DPI` : '';
    return `${device.name} → ${name}${bounds}${dpi}`;
  });
  return {
    message: edgeMapped ? t('Touch is mapped to the XENEON EDGE') : t('Check the XENEON EDGE touch mapping'),
    detail: [layout, ...description].join('\n'),
  };
}

function openTouchSetup(dialog,t = identity) {
  const control = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'control.exe');
  execFile(control, ['/name', 'Microsoft.TabletPCSettings'], (err) => {
    if (err) dialog.showErrorBox(t('Windows touch setup'), err.message);
  });
}

async function showTouchDiagnostics({ screen, dialog, clipboard, t = identity }) {
  let report;
  try {
    const displays = screen.getAllDisplays();
    report = summarizeTouch(readTouchDevices(), displays.map((display) => ({
      ...display,
      physical: screen.dipToScreenRect(null, display.bounds),
      dpi: Math.round(display.scaleFactor * 96),
    })), findEdgeDisplay(displays)?.id,t);
  } catch (err) {
    report = { message: t('Touch diagnostics unavailable'), detail: err.message };
  }
  const { response } = await dialog.showMessageBox({
    type: 'info',
    title: t('Lastra · Touch diagnostics'),
    ...report,
    buttons: ['Close', 'Configure Windows touch', 'Copy diagnostics'].map(t),
    cancelId: 0,
    defaultId: 0,
  });
  if (response === 1) openTouchSetup(dialog,t);
  if (response === 2) clipboard.writeText(`${report.message}\n${report.detail}`);
}

module.exports = { openTouchSetup, showTouchDiagnostics, summarizeTouch, sameBounds };
