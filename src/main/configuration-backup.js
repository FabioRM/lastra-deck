'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { writeAtomic } = require('./write-atomic');
const { portableFeeds } = require('./feeds');
const { writeExchangeFile } = require('./profile-exchange');

const SETTINGS = ['deck-appearance.json', 'deck-navigation.json', 'interface-language.json', 'pomodoro.json',
  'timers.json', 'tool-choices.json', 'weather.json', 'feeds.json', 'deck-shortcuts.json', 'deck-view-only.json', 'deck-pet.json', 'aquarium.json',
  'workspaces.json', 'watchlist.json', 'streaming-watchlist.json', 'snippets.json', 'audio-presets.json'];
const EXTRA = /^(?:profile(?:-[a-z]+)?|deck-shortcuts-[a-z]+)\.json$/;
const allowed = name => SETTINGS.includes(name) || EXTRA.test(name);
const MAX_BYTES = 16 * 1024 * 1024;
const pendingName = 'configuration-restore.pending';
const journalName = 'configuration-restore.journal';

function regularFile(file, max = MAX_BYTES) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.nlink !== 1 || stat.size > max) throw new Error('Choose a regular configuration file of a supported size.');
  return fs.readFileSync(file, 'utf8');
}

function readBundle(file) {
  return validateBundle(JSON.parse(regularFile(file).replace(/^\uFEFF/,'')));
}

function portableSettings(name, data) {
  if (name === 'feeds.json') return portableFeeds(data);
  if (name === 'weather.json') {
    const location = require('./weather').normalizeLocation(data);
    if (!location) throw new Error('Invalid weather location.');
    return { version: 1, ...location };
  }
  if (name === 'streaming-watchlist.json') {
    const { normalizeTitles } = require('./app-view-netflix');
    const { streamingUrl } = require('./app-view-watchlist');
    return { version: 1, titles: normalizeTitles(data, streamingUrl) };
  }
  return data;
}

function validateBundle(bundle) {
  if (![1,2].includes(bundle?.version) || !bundle.files || typeof bundle.files !== 'object' || Array.isArray(bundle.files))
    throw new Error('Unknown configuration backup format.');
  const entries = Object.entries(bundle.files);
  if (!entries.length || entries.length > 64) throw new Error('Invalid configuration file count.');
  return {version:2, files:Object.fromEntries(entries.map(([name,data]) => {
    if (!allowed(name) || !data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid configuration entry.');
    if (name.startsWith('profile')) require('./profile').validateProfile(data);
    else if (!Number.isInteger(data.version) || data.version < 1 || data.version > (name === 'deck-pet.json' ? 3 : 1))
      throw new Error('Unsupported settings version in ' + name);
    if (name === 'workspaces.json') require('./workspaces').normalizeWorkspaces(data);
    if (name === 'snippets.json') require('./snippet-library').normalizeSnippets(data);
    if (name === 'audio-presets.json' && (!data.presets || typeof data.presets !== 'object' || Array.isArray(data.presets))) throw new Error('Invalid audio presets.');
    if (name === 'watchlist.json' && !Array.isArray(data.pins)) throw new Error('Invalid watchlist.');
    return [name, portableSettings(name, data)];
  }))};
}

function readSettings(directory, names = SETTINGS) {
  const selected = new Set(names);
  for (const name of fs.readdirSync(directory)) if (EXTRA.test(name)) selected.add(name);
  const files = {};
  for (const name of selected) {
    const file = path.join(directory, name);
    try {
      const data = JSON.parse(regularFile(file).replace(/^\uFEFF/, ''));
      files[name] = portableSettings(name, data);
    } catch (error) {
      if (error.code !== 'ENOENT') throw new Error(`Could not read ${name}.`);
    }
  }
  return { version: 2, files };
}

function exportSettings(directory, file, profiles = []) {
  const destination = path.join(fs.realpathSync(path.dirname(file)),path.basename(file));
  const relative = path.relative(fs.realpathSync(directory), destination);
  if (!relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) throw new Error('Save the backup outside the Lastra settings folder.');
  try { const stat = fs.lstatSync(file); if (!stat.isFile() || stat.nlink !== 1) throw new Error('Choose a separate regular file.'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const text = JSON.stringify(readSettings(directory),null,2);
  if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('Configuration backup is too large.');
  writeExchangeFile(file,text,profiles);
}

function stageRestore(directory, bundle) {
  writeAtomic(path.join(directory,pendingName),JSON.stringify(validateBundle(bundle)),{mode:0o600});
}

function recover(directory, journal) {
  const entries = Object.entries(journal);
  for (const [name,text] of entries) {
    if (!allowed(name) || (text !== null && typeof text !== 'string')) throw new Error('Invalid restore journal.');
  }
  const failures = [];
  for (const [name,text] of entries) {
    const file = path.join(directory,name);
    try {
      if (text === null) fs.rmSync(file,{force:true});
      else if (!fs.existsSync(file) || regularFile(file) !== text) writeAtomic(file,text,{mode:0o600});
    } catch { failures.push(name); }
  }
  if (failures.length) throw new Error('Could not recover ' + failures.join(', '));
}

// Runs before the stores and their file watchers start.
function applyStagedRestore(directory, replace = writeAtomic) {
  const pending = path.join(directory,pendingName), journalFile = path.join(directory,journalName);
  if (fs.existsSync(journalFile)) {
    recover(directory,JSON.parse(regularFile(journalFile,MAX_BYTES*4)));
    fs.rmSync(pending,{force:true});
    fs.unlinkSync(journalFile);
    return;
  }
  if (!fs.existsSync(pending)) return;
  const {files} = readBundle(pending);
  const journal = {};
  for (const name of Object.keys(files)) {
    try { journal[name] = regularFile(path.join(directory,name)); }
    catch (error) { if (error.code !== 'ENOENT') throw error; journal[name] = null; }
  }
  if (files['feeds.json'] && journal['feeds.json']) {
    const previous = JSON.parse(journal['feeds.json'].replace(/^\uFEFF/,''));
    for (const field of ['weatherApiKey','weatherApiKeyProtected','quotesApiKey','quotesApiKeyProtected']) {
      if (typeof previous[field] === 'string') files['feeds.json'][field] = previous[field];
    }
  }
  const before = JSON.stringify(journal);
  if (Buffer.byteLength(before) > MAX_BYTES*4) throw new Error('Local configuration is too large to restore safely.');
  writeAtomic(journalFile,before,{mode:0o600});
  try {
    for (const [name,value] of Object.entries(files)) replace(path.join(directory,name),JSON.stringify(value,null,2)+'\n');
    fs.unlinkSync(pending);
  } catch (error) {
    recover(directory,journal);
    fs.rmSync(pending,{force:true});
    fs.unlinkSync(journalFile);
    throw error;
  }
  fs.unlinkSync(journalFile);
}

function restoreOnStart(directory, report) {
  try { applyStagedRestore(directory); }
  catch (error) {
    if (fs.existsSync(path.join(directory,journalName))) throw error;
    const pending = path.join(directory,pendingName);
    if (fs.existsSync(pending)) fs.renameSync(pending,pending+'.failed-'+Date.now());
    report(error.message);
  }
}

module.exports = { SETTINGS, readSettings, exportSettings, readBundle, stageRestore, applyStagedRestore, restoreOnStart };
