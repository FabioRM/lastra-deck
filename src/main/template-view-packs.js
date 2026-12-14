// @ts-check
'use strict';

const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {writeAtomic} = require('./write-atomic');
const {normalizeCustomViews} = require('./custom-app-views');
const {BUILT_IN_APP_VIEWS} = require('./app-view-catalog');
const {drivingPages} = require('./driving-templates');

const reserved = BUILT_IN_APP_VIEWS.map(view => view.id);
const limit = 256 * 1024;

function viewPack(pageId) {
  const page = drivingPages().find(item => item.id === pageId);
  if (!page) throw Error('Unknown template page.');
  const shortcuts = page.keys.filter(key => key.action.type === 'hotkey')
    .map(key => ({id:key.id,label:key.label.split(' · hold')[0],keys:key.action.keys}));
  return {id:'driving-' + page.id,version:2,name:page.name,category:'Driving',icon:'gauge',
    match:{executable:page.keys[0].action.targetApps[0]},shortcuts,
    widgets:page.widgets.filter(item => ['audio-fader','timers'].includes(item.type)).map(({layout,...widget}) => widget)};
}

function planViewPack(file,pageId) {
  const {id:stem,version,...pack} = viewPack(pageId);
  let text;
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > limit) throw Error('Choose a local custom app views file up to 256 KB.');
    text = fs.readFileSync(file,'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const config = text === undefined ? {version:1,views:[]} : JSON.parse(text.replace(/^\uFEFF/,''));
  normalizeCustomViews(config,reserved);
  const copies = config.views.filter(item => item.id.startsWith(stem + '-v'));
  const base = stem + '-v' + version;
  let id = base;
  for (let n = 2; copies.some(view => view.id === id); n++) id = base + '-' + n;
  const entry = {...pack,id,name:pack.name + ' · ' + id.slice(stem.length + 1),noLaunch:true};
  const proposed = {version:1,views:[...config.views,entry]};
  const normalized = normalizeCustomViews(proposed,reserved);
  const next = JSON.stringify(proposed,null,2) + '\n';
  if (Buffer.byteLength(next) > limit) throw Error('Make room in your custom app views first.');
  const token = createHash('sha256').update(JSON.stringify([text,next])).digest('hex');
  function describe(view) {
    return {name:view.name,id:view.id,app:view.match.executable,commands:view.commands.map(item => item.label),
      widgets:view.widgets.map(item => item.type)};
  }
  const previous = normalized.filter(view => copies.some(item => item.id === view.id)).map(describe);
  return {next,review:{token,previous,install:describe(normalized.at(-1)),shortcuts:pack.shortcuts}};
}

function installViewPack(file,pageId,token) {
  const {next,review} = planViewPack(file,pageId);
  if (review.token !== token) throw Error('The app views changed. Preview the pack again.');
  writeAtomic(file,next);
  return {ok:true,id:review.install.id};
}

module.exports = {planViewPack,installViewPack};
