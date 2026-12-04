'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readJsonSettings, writeJsonSettings } = require('./json-settings-file');
const { normalizeAquarium, normalizeNightLighting } = require('../shared/aquarium');
const MAX_BYTES = 2 * 1024 * 1024;

class AquariumSettings {
  constructor(file, log = () => {}) {
    this.file = file;
    this.lightingPreview = null;
    let retired = [];
    const state = readJsonSettings(file, {
      maxBytes: MAX_BYTES,
      parse(data) {
        if (data?.version !== 1) throw new Error('Invalid aquarium settings.');
        if (Array.isArray(data.configurations)) retired = data.configurations;
        return {current: normalizeAquarium(data.settings)};
      },
      fallback: () => ({current: normalizeAquarium()}),
      onError: () => log('Could not read aquarium settings.'),
    });
    Object.assign(this, state);
    // Saved scenery configurations were replaced by random scenery generation. Keep a copy of any
    // that remain next to the settings file, then drop them from the settings themselves.
    if (retired.length) {
      const name = 'aquarium-configurations-backup';
      let backup = path.join(path.dirname(file), `${name}.json`);
      if (fs.existsSync(backup)) backup = path.join(path.dirname(file), `${name}-${Date.now()}.json`);
      try {
        fs.writeFileSync(backup, JSON.stringify({ version: 1, configurations: retired }, null, 2));
        this.write(this.current);
        log(`Moved ${retired.length} saved habitat configurations to ${path.basename(backup)}.`);
      } catch {
        log('Could not retire the saved habitat configurations.');
      }
    }
  }

  previewLighting(value) {
    if (value === null) {
      this.lightingPreview = null;
    } else {
      if ((!['day', 'night'].includes(value?.mode) && !(value?.mode === 'auto' && value.settings))
        || !Number.isFinite(value.nightBrightness) || !Number.isFinite(value.glowIntensity)
        || (value.nightBioluminescence !== undefined && typeof value.nightBioluminescence !== 'boolean')) {
        throw new Error('Invalid aquarium lighting preview.');
      }
      this.lightingPreview = { mode: value.mode, ...normalizeNightLighting({
        ...value, nightBioluminescence: value.nightBioluminescence ?? this.current.nightBioluminescence,
      }), ...(value.settings ? {settings: normalizeAquarium(value.settings)} : {}) };
    }
    return this.lightingPreview;
  }

  write(current) {
    const data = {version: 1, settings: current};
    if (Buffer.byteLength(JSON.stringify(data)) + 1 > MAX_BYTES) throw new Error('Habitat settings are too large.');
    writeJsonSettings(this.file, data, {failure: 'Could not save aquarium settings.'});
    this.current = current;
  }

  configure(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid aquarium settings.');
    const current = normalizeAquarium(settings);
    this.write(current);
    if (this.lightingPreview) this.previewLighting({ ...current, mode: this.lightingPreview.mode, ...(this.lightingPreview.settings ? {settings: current} : {}) });
    return current;
  }
}

module.exports = { AquariumSettings };
