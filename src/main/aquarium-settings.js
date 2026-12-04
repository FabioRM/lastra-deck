'use strict';

const { readJsonSettings, writeJsonSettings } = require('./json-settings-file');
const { normalizeAquarium, normalizeNightLighting } = require('../shared/aquarium');
const MAX_BYTES = 2 * 1024 * 1024;

class AquariumSettings {
  constructor(file, log = () => {}) {
    this.file = file;
    this.lightingPreview = null;
    const state = readJsonSettings(file, {
      maxBytes: MAX_BYTES,
      parse(data) {
        if (data?.version !== 1) throw new Error('Invalid aquarium settings.');
        const configurations = Array.isArray(data.configurations) ? data.configurations
          .filter(entry => typeof entry?.name === 'string' && entry.name.trim() && entry.settings)
          .map(({name, settings}) => ({name: name.slice(0, 64), settings: normalizeAquarium(settings)})) : [];
        return {current: normalizeAquarium(data.settings), configurations};
      },
      fallback: () => ({current: normalizeAquarium(), configurations: []}),
      onError: () => log('Could not read aquarium settings.'),
    });
    Object.assign(this, state);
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

  write(current, configurations) {
    const data = {version: 1, settings: current, configurations};
    if (Buffer.byteLength(JSON.stringify(data)) + 1 > MAX_BYTES) throw new Error('Configuration library is full.');
    writeJsonSettings(this.file, data, {failure: 'Could not save aquarium settings.'});
    this.configurations = configurations;
    this.current = current;
  }

  deleteConfiguration(name) {
    if (typeof name !== 'string' || !name.trim()) throw new Error('Invalid configuration name.');
    const configurations = this.configurations.filter(entry => entry.name !== name);
    if (configurations.length !== this.configurations.length) this.write(this.current, configurations);
    return this.configurations;
  }

  configure(settings, name) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid aquarium settings.');
    const current = normalizeAquarium(settings);
    const configurations = [...this.configurations];
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim() || name.trim().length > 64) throw new Error('Invalid configuration name.');
      name = name.trim();
      const index = configurations.findIndex(entry => entry.name.toLowerCase() === name.toLowerCase());
      if (index >= 0) configurations[index] = {name, settings: current};
      else configurations.push({name, settings: current});
    }
    this.write(current, configurations);
    if (this.lightingPreview) this.previewLighting({ ...current, mode: this.lightingPreview.mode, ...(this.lightingPreview.settings ? {settings: current} : {}) });
    return current;
  }
}

module.exports = { AquariumSettings };
