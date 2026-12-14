'use strict';

const {createHash} = require('node:crypto');
const {catalog,defaultSettings} = require('../shared/widget-layout');
const {capabilities,read} = require('../shared/widget-packages');
const {packagePages} = require('../shared/page-builder');

const types = Object.keys(capabilities);
const inputSchema = {type:'object',additionalProperties:false,required:['operation'],properties:{
  operation:{type:'string',enum:['providers','scaffold','validate','preview','package']},
  query:{type:'string',maxLength:100},
  type:{type:'string',enum:types},
  manifest:{type:'object',description:'A schemaVersion 1 Lastra manifest. Pass JSON data only.'},
}};
const outputSchema = {type:'object',required:['bridge','contract'],properties:{
  bridge:{type:'integer'},contract:{type:'object'},providers:{type:'array',items:{type:'object'}},
  manifest:{type:'object'},review:{type:'object'},preview:{type:'array',items:{type:'object'}},artifact:{type:'object'},
}};
const contract = {schemaVersion:1,maximumBytes:65536,settings:'0–16 named choices with a default',
  components:'1–12 widgets and up to 6 media actions. Each ID must be unique.',
  feedback:'Each widget must declare its provider scope. Declare exactly the union of scopes used.',
  mediaActions:['prev','playpause','next'],actionScope:'media',scripts:false,directNetwork:false,
  compatibility:'Lastra declarative widgets v1. iCUE replacements require local editor review. Native plugins are unsupported.',
  publication:'Unsigned local .lastrawidget JSON. Review permissions in Page builder. No install or publication.',
  documentation:'docs/widget-packages.md'};

function fixture(type, settings) {
  switch (type) {
    case 'world-clock': {
      const instant = '2026-01-15T13:05:00Z';
      const zone = settings.zone === 'local' ? 'UTC' : settings.zone;
      const clock = new Intl.DateTimeFormat('en-US',{timeZone:zone,hour:'2-digit',minute:'2-digit',hour12:settings.format==='12'});
      return {sample:{instant,zone},text:zone+' · '+clock.format(new Date(instant))};
    }
    case 'now-playing':
      return {sample:{artist:'Demo',title:'Sunrise',playback:'playing'},text:'Sunrise · Demo   ‹  Ⅱ  ›'};
    case 'system-metric': {
      const shape = settings.shape;
      const label = catalog[type].fields.metric.choices[settings.metric];
      const unit = settings.metric.endsWith('Temp') ? '°C' : '%';
      const series = [28,32,31,40,44];
      const amount = ({mean30:35,peak30:44,low30:28,change30:5})[shape] ?? 44;
      const graph = shape === 'graph' ? ' ▂▄▃▆█' : '';
      return {sample:{series,previousMean:30},text:label+' · '+catalog[type].fields.shape.choices[shape]+' '+amount+unit+graph};
    }
    case 'forecast': {
      const days = ['Today 10–18°C','Tomorrow 8–17°C','Saturday 9–16°C'].slice(0,settings.days);
      return {sample:{days},text:days.join(' · ')};
    }
    case 'air-quality':
      return {sample:{eu:24,us:42},text:settings.scale==='us' ? 'US AQI · 42' : 'European AQI · 24'};
  }
}

function author(args) {
  const {operation,type,manifest,query} = args;
  const valid = inputSchema.properties.operation.enum.includes(operation);
  if (!valid || Object.keys(args).some(key=>key!=='operation' && key!==
      (operation==='providers' ? 'query' : operation==='scaffold' ? 'type' : 'manifest'))) {
    throw Error('Choose a widget operation and only its parameters.');
  }
  const base = {bridge:1,contract};
  if (operation === 'providers') {
    if (query!==undefined && (typeof query!=='string' || query.length>100)) throw Error('Use a short provider query.');
    const providers = types.map(type=>{
      const {name,fields,requirement,provider} = catalog[type];
      return {type,name,provider,fields,requirement,scope:capabilities[type],sample:fixture(type,defaultSettings(type)),
        support:'Bundled adapter',platform:type==='now-playing' ? 'Windows' : 'Lastra desktop'};
    }).filter(row=>[row.type,row.name,row.provider,row.scope,...Object.keys(row.fields)]
      .join(' ').toLowerCase().includes((query??'').trim().toLowerCase()));
    return {...base,providers};
  }
  if (operation === 'scaffold') {
    if (!types.includes(type)) throw Error('Choose a supported provider type.');
    const scope = capabilities[type];
    return {...base,manifest:{schemaVersion:1,id:'local.'+type,name:catalog[type].name,version:'1.0.0',
      capabilities:[scope],settings:[],actions:[],widgets:[{id:'main',type,settings:defaultSettings(type),feedback:scope}]}};
  }
  if (manifest?.schemaVersion !== 1) throw Error('Supply a version 1 Lastra manifest.');
  const raw = JSON.stringify(manifest);
  const review = read(raw);
  const plan = packagePages({pages:[]},manifest.name,review);
  const result = {...base,review:{valid:true,name:manifest.name,version:manifest.version,id:manifest.id,
    requirements:plan.requirements,permissions:manifest.capabilities,settings:review.widgets.map(widget=>widget.settings)}};
  if (operation === 'preview') {
    return {...result,preview:plan.pages.map(page=>({name:page.name,grid:page.grid,fixture:true,
      cards:page.widgets.map(({type,settings,layout})=>({type,layout,...fixture(type,settings)})),
      keys:page.keys.flatMap((key,slot)=>key ? [{slot,label:key.label,command:key.action.key}] : [])}))};
  }
  if (operation === 'package') {
    return {...result,artifact:{filename:'widget-'+manifest.id+'.lastrawidget',encoding:'utf8',bytes:Buffer.byteLength(raw),
      sha256:createHash('sha256').update(raw).digest('hex'),signed:false,content:raw}};
  }
  return result;
}

module.exports = {author,inputSchema,outputSchema};
