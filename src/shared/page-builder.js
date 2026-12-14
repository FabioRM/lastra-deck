'use strict';

{
  const { catalog, defaultSettings, findPosition, occupiedCells, cells } =
    typeof module === 'object' ? require('./widget-layout') : window.LastraWidgetLayout;
  const { createProfileKeys } = typeof module === 'object' ? require('./profile-keys') : window.LastraProfileKeys;
  const grid = { cols: 6, rows: 3 };
  const id = () => crypto.randomUUID();
  const tokens = value => String(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
  const rules = [
    ['meeting riunione meetings conferenza call', 'mic microphone next-event timers'],
    ['music musica playback player audio', 'now-playing playpause next volume'],
    ['monitor monitoring monitoraggio prestazioni performance sistema telemetry telemetria', 'cpu gpu ram'],
    ['weather meteo tempo', 'weather'],
    ['forecast previsioni', 'forecast'],
    ['aqi aria pollution inquinamento', 'air-quality'],
    ['calendar calendario events event eventi appuntamenti agenda', 'next-event'],
    ['time clock orologio ora fuso', 'world-clock'],
    ['rss atom notizie headlines podcast news feed', 'feed-list'],
    ['json', 'json-value'],
    ['timer timers crono stopwatch cronometro', 'timers'],
    ['spotify', 'spotify'],
    ['netflix', 'netflix'],
    ['media riproduzione', 'now-playing'],
    ['volume fader output altoparlanti speakers', 'volume'],
    ['mic microphone microfono', 'microphone mic'],
    ['mute muto silenzia', 'mic'],
    ['play pause pausa riproduci', 'playpause'],
    ['next avanti successivo', 'next'],
    ['cpu processore', 'cpu'],
    ['gpu grafica', 'gpu'],
    ['ram memory memoria', 'ram'],
  ];
  const actions = {
    mic: ['Toggle microphone', 'mic', { type:'audio', device:'microphone' }, 'Windows audio'],
    playpause: ['Play / pause', 'play', { type:'media', key:'playpause' }, 'Windows media'],
    next: ['Next track', 'skip-forward', { type:'media', key:'next' }, 'Windows media'],
  };

  function uniqueName(profile, label, pages) {
    const used = new Set([...profile.pages, ...pages].map(page => page.name.toLowerCase()));
    const name = label.trim().slice(0,40);
    if (!name || /\p{Cc}/u.test(name)) throw Error('Enter a page name.');
    let candidate = name;
    for (let i=2; used.has(candidate.toLowerCase()); i++) {
      const suffix = ' ' + i;
      candidate = name.slice(0,40-suffix.length) + suffix;
    }
    return candidate;
  }

  function buildPages(profile, name, entries) {
    const pages = [];
    let page;
    const requirements = new Set();
    for (const entry of entries) {
      const size = entry.widget ? catalog[entry.widget.type].size : {cols:1,rows:1};
      const place = () => findPosition(grid, occupiedCells(grid,page.keys,page.widgets),size);
      let layout = page && page.widgets.length < 12 && place();
      if (!layout) {
        if (profile.pages.length + pages.length >= 16) throw Error('Not enough room for the new pages.');
        page = { id:id(), name:uniqueName(profile,name,pages), apps:[], grid:{...grid}, keys:Array(18).fill(null), widgets:[] };
        pages.push(page);
        layout = place();
      }
      if (entry.widget) page.widgets.push({ ...entry.widget, layout });
      else page.keys[cells(layout,grid.cols)[0]] = entry.key;
      requirements.add(entry.requirement);
    }
    if (!pages.length) throw Error('No matching items. Try another description.');
    return { pages, requirements:[...requirements] };
  }

  function describe(profile, name, description, translate = text => text) {
    const words = new Set(tokens(description));
    const selected = new Set();
    for (const [terms, items] of rules) {
      if (terms.split(' ').some(term => words.has(term))) for (const item of items.split(' ')) selected.add(item);
    }
    const entries = Array.from(selected, kind => {
      if (Object.hasOwn(actions, kind)) {
        const [label,icon,action,requirement] = actions[kind];
        return { key:{id:id(), label:translate(label), icon, action:{...action}, category:kind === 'mic' ? 'meeting' : 'media'}, requirement };
      }
      const metric = ['cpu','gpu','ram'].includes(kind);
      const fader = ['microphone','volume'].includes(kind);
      const type = metric ? 'system-metric' : fader ? 'audio-fader' : kind;
      const settings = defaultSettings(type);
      if (metric) Object.assign(settings,{metric:kind,shape:'graph'});
      if (fader) settings.device = kind === 'microphone' ? 'microphone' : 'output';
      const {provider, requirement} = catalog[type];
      return { widget:{id:id(),type,settings}, requirement:provider + ' · ' + translate(requirement) };
    });
    return buildPages(profile,name,entries);
  }

  function packagePages(profile,title,review) {
    const {manifest,widgets,keys,warnings} = review;
    const entries = widgets.map(({type,settings,requirement},i) => ({
      widget:{id:id(),type,settings,isolation:{version:1,scope:manifest.widgets[i].feedback}},requirement}));
    entries.push(...keys.map(key => ({key:{...key,id:id()},requirement:'Windows media'})));
    const result = buildPages(profile,title,entries);
    result.requirements.unshift(manifest.id + ' · v' + manifest.version, 'Unsigned local package',
      ...(manifest.capabilities.includes('weather-location') ? ['Network via Lastra · Open-Meteo or OpenWeather for the configured location'] : []),
      ...(manifest.capabilities.includes('telemetry') ? ['Telemetry · may use the configured sensor server'] : []),
      ...(!manifest.capabilities.some(scope=>['weather-location','telemetry'].includes(scope)) ? ['Network · none'] : []),
      'Isolated display · no package scripts',
      ...manifest.capabilities.map(scope => 'Permission · ' + scope),...warnings);
    return result;
  }

  function steamPages(profile,title,games,wanted) {
    if (!wanted.length || wanted.length > 72) throw Error('Select up to 72 games.');
    const entries = [...new Set(wanted)].map(appId => {
      const match = games.find(game => game.id === appId);
      if (!match || !/^[1-9]\d{0,9}$/.test(appId)) throw Error('Refresh the game list.');
      return {key:{id:'steam-' + appId,icon:'gamepad-2',category:'app',label:match.name.slice(0,40),
        ...(match.image ? {image:match.image} : {}),action:{type:'open',target:'steam://run/' + appId}},
        requirement:'Steam · Windows'};
    });
    return buildPages(profile,title,entries);
  }

  function sceneNames(snapshot) {
    if (snapshot?.status !== 'connected' || !Array.isArray(snapshot.scenes)) throw Error('Connect OBS and refresh the scene list.');
    const names = snapshot.scenes.filter(name => typeof name === 'string' && /^\P{Cc}{1,200}$/u.test(name) && name.trim());
    return [...new Set(names)].sort();
  }

  function scenePages(profile, title, names, bus, snapshot) {
    const available = new Set(sceneNames(snapshot));
    if (!['program','preview'].includes(bus) || !names.length || names.some(name => !available.has(name))) {
      throw Error('Choose available scenes and a bus.');
    }
    const entries = [...new Set(names)].sort().map(scene => {
      // The exact name is the OBS target. Never address a scene by list position.
      const action = { type:'obs-scene', scene, bus };
      let digest = 2166136261;
      for (let i=0; i<scene.length; i++) digest = Math.imul(digest ^ scene.charCodeAt(i), 16777619);
      const keyId = 'obs-' + bus + '-' + (digest >>> 0).toString(16);
      return { key:{ id:keyId, label:scene.slice(0,40), icon:'clapperboard', category:'media', action,
        ...(bus === 'program' ? {confirm:{mode:'prompt'}} : {}) },
        requirement:bus === 'preview' ? 'OBS · Studio Mode' : 'OBS · Program' };
    });
    return buildPages(profile,title,entries);
  }

  function capture(profile, page, index) {
    const key = createProfileKeys(profile).resolve(page.keys[index], page);
    if (!key?.action || key.release || key.repeatOnHold || !['hotkey','media','audio','obs-scene','open','launch',
      'text','timer','workspace','spotify-playback','sound','delay','wait-for'].includes(key.action.type)) {
      throw Error('Choose a single tap action without a release or repeat.');
    }
    return { label:key.label || key.id, action:structuredClone(key.action) };
  }

  function record(profile, page, label, steps) {
    if (!profile.pages.includes(page)) throw Error('Choose a regular page to record a sequence.');
    if (!label.trim() || label.trim().length > 40 || /\p{Cc}/u.test(label)) throw Error('Enter a key label.');
    if (!steps.length || steps.length > 20 || steps.every(step => step.action.type === 'delay')) throw Error('Record 1–20 steps including an action.');
    for (const {action} of steps) {
      if (action.type === 'delay' && (!Number.isInteger(action.ms) || action.ms < 0 || action.ms > 10000)) {
        throw Error('Enter a delay from 0 to 10000 ms.');
      }
    }
    const bounds = page.grid ?? profile.grid;
    const slot = findPosition(bounds,occupiedCells(bounds,page.keys,page.widgets),{cols:1,rows:1});
    if (!slot) throw Error('Free one slot on this page before recording.');
    const index = cells(slot,bounds.cols)[0];
    const keys = page.keys.slice();
    while (keys.length <= index) keys.push(null);
    const action = { type:'sequence',steps:structuredClone(steps.map(step => step.action)) };
    keys[index] = { id:id(),label:label.trim(),icon:'list-ordered',category:'system',confirm:{mode:'prompt'},action };
    return { pages:[{...page,keys}], index, replace:page.id, requirements:['Confirmation before playback'] };
  }

  function candidate(profile, plan) {
    const pages = plan.replace ? profile.pages.map(page => page.id === plan.replace ? plan.pages[0] : page) :
      [...profile.pages,...plan.pages];
    return { ...profile, pages };
  }

  const api = { describe, packagePages, steamPages, sceneNames, scenePages, capture, record, candidate };
  if (typeof module === 'object') module.exports = api;
  else window.LastraPageBuilder = api;
}
