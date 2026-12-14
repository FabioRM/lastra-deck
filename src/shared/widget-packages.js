'use strict';

// Declarative packages are translated to ordinary Lastra widgets. They never
// supply script, markup, IPC messages, URLs, paths or executable targets.
{
  const {catalog,defaultSettings} = typeof module === 'object' ? require('./widget-layout') : window.LastraWidgetLayout;
  const capabilities = {
    'world-clock':'clock', 'air-quality':'weather-location', 'system-metric':'telemetry',
    'now-playing':'media', forecast:'weather-location',
  };
  const actions = {playpause:'play',next:'skip-forward',prev:'skip-back'};
  const identifier = /^[a-z][a-z0-9-]{0,39}$/;
  function check(yes,message) {
    if (!yes) throw Error(message);
  }
  function object(value,fields) {
    check(value && typeof value === 'object' && !Array.isArray(value) &&
      Object.keys(value).every(key => fields.includes(key)),'Unsupported package field.');
  }
  const label = value => typeof value === 'string' && value.trim().length && /^[^\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]{1,40}$/.test(value);

  function inspect(input) {
    object(input,['schemaVersion','id','version','name','capabilities','settings','widgets','actions']);
    check(input.schemaVersion === 1 && typeof input.version === 'string' && /^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(input.version),
      'Use schema version 1 and a three-part package version.');
    check(typeof input.id === 'string' && /^[a-z][a-z0-9.-]{2,62}$/.test(input.id) && label(input.name),'Invalid package ID or name.');
    check(Array.isArray(input.widgets) && input.widgets.length > 0 && input.widgets.length <= 12 &&
      Array.isArray(input.actions) && input.actions.length <= 6,'Choose 1–12 widgets and up to six actions.');
    check(Array.isArray(input.settings) && input.settings.length <= 16,'Declare up to 16 settings.');
    const settings = new Map(),used = new Set(),ids = new Set(),required = new Set();
    function unique(id) {
      check(typeof id === 'string' && identifier.test(id) && !ids.has(id),'Use unique component IDs.');
      ids.add(id);
    }
    for (const setting of input.settings) {
      object(setting,['id','label','choices','default']);
      unique(setting.id);
      check(label(setting.label) && Array.isArray(setting.choices) && setting.choices.length && setting.choices.length <= 32 &&
        new Set(setting.choices).size === setting.choices.length && setting.choices.includes(setting.default),
      'Each setting needs choices and a default.');
      settings.set(setting.id,setting);
    }
    const widgets = input.widgets.map(item => {
      object(item,['id','type','settings','feedback']);
      unique(item.id);
      check(typeof item.type === 'string' && Object.hasOwn(capabilities,item.type),'Unsupported widget type.');
      const scope = capabilities[item.type];
      check(item.feedback === scope,'Feedback must match the widget provider.');
      required.add(scope);
      const {fields,requirement} = catalog[item.type];
      const values = defaultSettings(item.type);
      object(item.settings,Object.keys(fields));
      for (const [field,value] of Object.entries(item.settings)) {
        const rule = fields[field];
        const allowed = choice => rule.choices ? typeof choice === 'string' && Object.hasOwn(rule.choices,choice) :
          Number.isInteger(choice) && choice >= rule.min && choice <= rule.max;
        if (typeof value === 'object' && value !== null) {
          object(value,['setting']);
          const source = settings.get(value.setting);
          check(source && source.choices.every(allowed),'A setting has an unsupported choice.');
          used.add(source.id);
          values[field] = source.default;
        } else {
          check(allowed(value),'Unsupported widget setting.');
          values[field] = value;
        }
      }
      return {type:item.type,settings:values,requirement};
    });
    check(used.size === settings.size,'Unused package setting.');
    const keys = input.actions.map(item => {
      object(item,['id','label','media']);
      unique(item.id);
      check(label(item.label) && typeof item.media === 'string' && Object.hasOwn(actions,item.media),'Unsupported package action.');
      required.add('media');
      return {label:item.label,icon:actions[item.media],category:'media',action:{type:'media',key:item.media}};
    });
    check(Array.isArray(input.capabilities) && input.capabilities.length === required.size &&
      [...required].every(item => input.capabilities.includes(item)),'Declare exactly the capabilities used.');
    return {manifest:input,widgets,keys,warnings:[]};
  }

  // Map two known manifest identities to local replacements, never their payloads.
  function icue(raw) {
    const samples = {'com.custom.flapclockcalendar':'world-clock','com.corsair.airquality':'air-quality'};
    const type = typeof raw?.id === 'string' && Object.hasOwn(samples,raw.id) && samples[raw.id];
    const warnings = ['Only a native Lastra equivalent is imported. HTML, scripts, artwork and settings are omitted.'];
    const known = ['author','id','name','description','version','preview_icon','min_framework_version','os','supported_devices','interactive'];
    for (const key of Object.keys(raw ?? {}).filter(key => !known.includes(key)).slice(0,20)) {
      warnings.push('Unsupported iCUE field: ' + key.slice(0,64));
    }
    if (raw?.interactive) warnings.push('Interactive controls are omitted.');
    if (raw?.permissions) warnings.push('iCUE permissions are never granted.');
    if (!type || raw.version !== '1.0.0' || !Array.isArray(raw.supported_devices) ||
        !raw.supported_devices.some(device => device?.type === 'dashboard_lcd')) {
      throw Error(['Unsupported iCUE manifest.',...warnings].join(' '));
    }
    const capability = capabilities[type];
    const result = inspect({schemaVersion:1,id:raw.id,name:catalog[type].name,version:'1.0.0',
      capabilities:[capability],settings:[],actions:[],widgets:[{id:'main',type,settings:{},feedback:capability}]});
    return {...result,warnings};
  }

  function read(text) {
    check(typeof text === 'string' && new TextEncoder().encode(text).length <= 65536,'Choose a JSON manifest up to 64 KiB.');
    const data = JSON.parse(text.replace(/^\uFEFF/,''));
    return data?.schemaVersion === undefined ? icue(data) : inspect(data);
  }

  const api = {read,inspect,icue,capabilities:Object.freeze(capabilities)};
  if (typeof module === 'object') module.exports = api;
  else window.LastraWidgetPackages = api;
}
