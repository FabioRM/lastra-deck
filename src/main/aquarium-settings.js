'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { readJsonSettings, writeJsonSettings } = require('./json-settings-file');
const { normalizeAquarium, normalizeNightLighting, captureHabitat, normalizeSavedHabitats, savedName,
  SAVED_LIMIT } = require('../shared/aquarium');
const MAX_BYTES = 2 * 1024 * 1024;
const BACKUP = /^aquarium-configurations-backup(?:-\d+)?\.json$/;

// Configurations saved before 2.5.0 held a whole settings snapshot under a name.
const fromSnapshot = (entries) => (Array.isArray(entries) ? entries : []).flatMap((entry) =>
  typeof entry?.name === 'string' && entry.settings && typeof entry.settings === 'object'
    ? [{ name: entry.name, ...captureHabitat(entry.settings) }] : []);

class AquariumSettings {
  constructor(file, log = () => {}) {
    this.file = file;
    this.lightingPreview = null;
    let legacy = [], imported = false;
    const state = readJsonSettings(file, {
      maxBytes: MAX_BYTES,
      parse(data) {
        if (data?.version !== 1) throw new Error('Invalid aquarium settings.');
        if (Array.isArray(data.configurations)) legacy = data.configurations;
        imported = data.backupImported === true;
        return {current: normalizeAquarium(data.settings), saved: normalizeSavedHabitats(data.savedHabitats)};
      },
      fallback: () => ({current: normalizeAquarium(), saved: []}),
      onError: () => log('Could not read aquarium settings.'),
    });
    Object.assign(this, state);
    this.backupImported = imported;
    // Bring back the configurations that 2.5.0 set aside next to the settings file, once, and any still
    // stored in the settings themselves. The backup files stay where they are.
    const restored = fromSnapshot(legacy);
    if (!imported) {
      let files = [];
      try { files = fs.readdirSync(path.dirname(file)).filter((name) => BACKUP.test(name)).sort(); } catch { /* no folder yet */ }
      for (const name of files) {
        try { restored.push(...fromSnapshot(JSON.parse(fs.readFileSync(path.join(path.dirname(file), name), 'utf8')).configurations)); }
        catch { log(`Could not read ${name}.`); }
      }
    }
    if (legacy.length || !imported) {
      const before = this.saved.length;
      this.saved = normalizeSavedHabitats([...this.saved, ...restored]);
      this.backupImported = true;
      try {
        if (legacy.length || restored.length) this.write(this.current);
        if (this.saved.length > before) log(`Restored ${this.saved.length - before} saved habitats.`);
      } catch {
        log('Could not restore the saved habitats.');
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

  write(current, saved = this.saved) {
    const data = {version: 1, settings: current, savedHabitats: saved, backupImported: this.backupImported === true};
    if (Buffer.byteLength(JSON.stringify(data)) + 1 > MAX_BYTES) throw new Error('Habitat settings are too large.');
    writeJsonSettings(this.file, data, {failure: 'Could not save aquarium settings.'});
    this.current = current;
    this.saved = saved;
  }

  configure(settings) {
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid aquarium settings.');
    const current = normalizeAquarium(settings);
    this.write(current);
    if (this.lightingPreview) this.previewLighting({ ...current, mode: this.lightingPreview.mode, ...(this.lightingPreview.settings ? {settings: current} : {}) });
    return current;
  }

  find(id) {
    return this.saved.find((entry) => entry.id === id) ?? null;
  }

  // Store a habitat under a name. A name already in the list, in any case, is replaced in place.
  saveHabitat(name, settings) {
    const label = savedName(name);
    if (!label) throw new Error('Enter a name for the habitat.');
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('Invalid aquarium settings.');
    const habitat = captureHabitat(settings);
    const index = this.saved.findIndex((entry) => entry.name.toLocaleLowerCase() === label.toLocaleLowerCase());
    if (index < 0 && this.saved.length >= SAVED_LIMIT) throw new Error('You can keep up to 40 saved habitats.');
    const used = new Set(this.saved.map((entry) => entry.id));
    let id = index >= 0 ? this.saved[index].id : '';
    for (let n = this.saved.length + 1; !id || (index < 0 && used.has(id)); n++) id = 'habitat-' + n;
    const entry = { id, name: label, ...habitat };
    const saved = index >= 0 ? this.saved.map((item, i) => i === index ? entry : item) : [...this.saved, entry];
    this.write(this.current, normalizeSavedHabitats(saved));
    return this.find(id);
  }

  renameHabitat(id, name) {
    const label = savedName(name);
    const entry = this.find(id);
    if (!entry) throw new Error('That saved habitat no longer exists.');
    if (!label) throw new Error('Enter a name for the habitat.');
    if (this.saved.some((item) => item.id !== id && item.name.toLocaleLowerCase() === label.toLocaleLowerCase())) {
      throw new Error('Another saved habitat already has that name.');
    }
    this.write(this.current, this.saved.map((item) => item.id === id ? { ...item, name: label } : item));
    return this.saved;
  }

  deleteHabitat(id) {
    if (!this.find(id)) throw new Error('That saved habitat no longer exists.');
    this.write(this.current, this.saved.filter((entry) => entry.id !== id));
    return this.saved;
  }
}

module.exports = { AquariumSettings };
