'use strict';

const { parseCombo, resolveCombo, VK } = require('./actions/keys');
const { shortcutGuardForAction } = require('../shared/shortcut-library');
const { release } = require('node:os');

function signature(chord, context, mapCharacter) {
  try {
    const keys = resolveCombo(parseCombo(chord), context?.keyboardHandle, mapCharacter);
    if (keys.some(key => !key.vk)) return;
    const codes = keys.map(key => key.vk === VK.rwin ? VK.win : key.vk);
    const ordinary = codes.filter(code => ![VK.ctrl, VK.shift, VK.alt, VK.win].includes(code));
    if (ordinary.length !== 1 || new Set(codes).size !== codes.length) return;
    return codes.sort((a,b) => a-b).join('/');
  } catch { return; }
}

// Restricted CSV dialect. Never retain unknown fields (including owner, path or title).
function parseGlobalShortcuts(text) {
  if (typeof text !== 'string' || text.length > 262144) throw Error('Invalid shortcut CSV.');
  const chords = new Set();
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n?|\n/).filter(line => line.trim());
  if (!lines.length || lines.length > 4096) throw Error('Invalid shortcut CSV.');
  let skipped = 0, index = 0;
  for (const [i,line] of lines.entries()) {
    if (line.length > 1024) throw Error('Invalid shortcut CSV.');
    const cells = [];
    const parser = /(?:^|,)\s*(?:"((?:[^"]|"")*)"|([^",]*))\s*(?=,|$)/gy;
    let offset = 0;
    while (offset < line.length) {
      const match = parser.exec(line);
      if (!match || parser.lastIndex <= offset) throw Error('Invalid shortcut CSV.');
      cells.push((match[1] ?? match[2]).trim());
      offset = parser.lastIndex;
    }
    const header = i === 0 ? cells.findIndex(cell => /^hot\s*key$/i.test(cell)) : -1;
    if (header >= 0) { index = header; continue; }
    const chord = cells[index]?.replace(/\bwindows\b/gi,'win');
    const code = chord && chord.length <= 100 && signature(chord, null, null);
    if (code) chords.add(code);
    else skipped++;
  }
  if (!chords.size) throw Error('No supported global shortcuts.');
  return { chords, skipped, at: Date.now(), os: release() };
}

function scopeOf(key) {
  return key.binding?.context ?? shortcutGuardForAction(key.action)?.mode;
}

function diagnoseShortcut({key, page, context, language, blocked, globals, snapshot, mapCharacter}) {
  const action = key.action;
  const steps = action?.type === 'sequence' ? action.steps : [action];
  const sequence = steps.map(step => step?.keys).filter(Boolean);
  const scope = scopeOf(key);
  const id = key.binding?.id ?? key.id.split(':').at(-1);
  const conflicts = new Set();
  let global = false, observed = false, altGr = false;
  const reason = key.unavailable || blocked(action);
  const code = chord => signature(chord, context, mapCharacter);
  if (!reason && context.platform !== 'linux') {
    for (const chord of sequence) {
      const token = code(chord);
      if (!token) continue;
      global ||= [...globals].some(binding => code(binding) === token);
      observed ||= Boolean(snapshot?.chords.has(token));
      if (mapCharacter && context.keyboardHandle && token.split('/').includes(String(VK.ctrl))
          && token.split('/').includes(String(VK.alt))) {
        // Only report a collision when the target layout really maps a printable character.
        for (const character of '@#€[]{}\\|~\x60^°µ£¢§¬´²³') {
          const value = mapCharacter(character, context.keyboardHandle);
          if ((value >> 8) === 6 || (value >> 8) === 7) {
            const codes = [VK.ctrl, VK.alt, value & 255, ...(value & 256 ? [VK.shift] : [])];
            if (codes.sort((a,b) => a-b).join('/') === token) { altGr = true; break; }
          }
        }
      }
    }
    const selected = sequence.length === 1 && code(sequence[0]);
    if (selected) for (const other of [...page.keys, ...page.searchKeys]) {
      if (!other || other.action?.type !== 'hotkey' || other.unavailable || blocked(other.action)
          || (other.binding?.id ?? other.id.split(':').at(-1)) === id) continue;
      if (scope && scopeOf(other) && scope !== scopeOf(other)) continue;
      if (code(other.action.keys) === selected) conflicts.add(other.label);
    }
  }
  return {
    target: context.executable || context.appId, mode: context.mode, language,
    layout: context.platform === 'linux' ? String(context.keyboardLayout ?? '')
      : context.keyboardLayout ? '0x' + context.keyboardLayout.toString(16).padStart(8,'0') : undefined,
    expected: key.label, scope, keys: sequence.join(' → '), catalog: key.reviewedNotation || key.binding?.notation,
    local: !!key.shortcutOverride, reason, global, altGr, observed,
    conflicts: [...conflicts].slice(0,8), imported: snapshot?.at, os: snapshot?.os,
  };
}

module.exports = { parseGlobalShortcuts, diagnoseShortcut };
