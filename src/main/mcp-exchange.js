'use strict';

const {createHash} = require('node:crypto');
const {prepareExchange,decodeExchange,inspectTree} = require('./profile-exchange');
const {previewStreamDeckProfile} = require('./stream-deck-import');
const {reviewPlan} = require('../editor/stream-deck-import');
const {parseCombo} = require('./actions/keys');
const {profileTemplates} = require('./profile-templates');
const {packs,packKeys} = require('./shortcut-packs');

const object = {type:'object'};
const string = {type:'string'};
const fields = {
  catalog:[],lastra:['data','page'],template:['id','page'],pack:['id','grid'],
  powertoys:['yaml','review','grid'],streamDeck:['base64','selection','grid','windowsSource'],
};
const inputSchema = {type:'object',additionalProperties:false,required:['source'],properties:{
  source:{type:'string',enum:Object.keys(fields)},id:string,page:string,
  data:{type:'object',description:'Supplied Lastra draft, profile or exchange bundle.'},
  language:{type:'string',enum:['en-US','it-IT']},grid:{type:'object',required:['cols','rows'],
    properties:{cols:{type:'integer',minimum:1,maximum:12},rows:{type:'integer',minimum:1,maximum:6}},additionalProperties:false},
  yaml:string,review:object,base64:string,windowsSource:{type:'boolean'},
  selection:{type:'array',items:{type:'object',required:['id'],additionalProperties:false,properties:{id:string,match:string}}},
  export:{type:'boolean',description:'Return an exchange bundle for review. No disk or deck changes.'},
}};
const outputSchema = {type:'object',required:['source','status'],properties:{
  source:string,status:string,summary:object,report:object,bundle:object,manifest:object,
}};

function profilePages(name, keys, grid, report) {
  const capacity = grid.rows*grid.cols;
  if (!keys.length) return {report};
  if (keys.length > capacity*16) throw Error('More than 16 pages. Choose a larger grid or a smaller pack.');
  const pages = [];
  for (let i=0;i<keys.length;i+=capacity) {
    const n = pages.length+1;
    pages.push({id:'import-'+n,name:name.slice(0,34)+' '+n,grid,keys:keys.slice(i,i+capacity)});
  }
  return {report,exchange:prepareExchange('profile',{name,grid,pages})};
}

function fromPack(id, language, grid) {
  const pack = packs.find(item=>item.id===id);
  if (!pack || !pack.executables?.length || pack.windowMode || pack.pathContains) {
    throw Error('Choose a Windows pack with exact application targets from the exchange catalog.');
  }
  const keys = [],unsupported = [];
  for (const key of packKeys(pack,{shortcutLanguage:language,mode:pack.previewMode})) {
    if (key.action?.type!=='hotkey' || key.unavailable || key.hold || key.double) {
      unsupported.push(key.id);
      continue;
    }
    const {id,label,icon,category,action,confirm} = key;
    keys.push({id,label,icon,category,action:{...action,targetApps:action.targetApps??pack.executables},...(confirm?{confirm}:{})});
  }
  return profilePages(pack.name,keys,grid,{unsupported,applications:pack.executables});
}

function fromPowerToys({yaml,review},grid) {
  if (typeof yaml !== 'string') throw Error('Supply the YAML contents.');
  const {inspectManifest} = require('../../scripts/powertoys-manifest');
  const model = inspectManifest(Buffer.from(yaml),{review});
  const report = {revision:model.release.tag,sha256:model.sha256,warnings:model.warnings,
    applications:model.processFilters,unsupported:[],included:[]};
  const keys = [];
  for (const section of model.sections) for (const entry of section.entries) {
    const label = (entry.name || section.name).slice(0,40);
    const detail = {row:entry.row,label,semantics:entry.semantics};
    if (model.backgroundProcess || model.processFilters.includes('*') ||
        !['ordered','alternatives','single'].includes(entry.semantics)) {
      report.unsupported.push({...detail,reason:model.backgroundProcess || model.processFilters.includes('*')
        ? 'Requires a foreground application' : entry.semantics});
      continue;
    }
    const steps = [];
    for (const [index,chord] of entry.chords.entries()) {
      const [key] = chord.keys;
      const name = key?.kind==='special' ? key.value.slice(1,-1).toLowerCase() :
        ['key','digit'].includes(key?.kind) ? key.value : '';
      const combo = [...chord.modifiers,name].join('+');
      try {
        if (!name || chord.keys.length!==1 || !parseCombo(combo).every(item=>item.vk)) throw Error();
        steps.push({type:'hotkey',keys:combo,targetApps:model.processFilters});
      } catch {
        report.unsupported.push({...detail,reason:'Unmapped chord',chord:index+1});
        if (entry.semantics!=='alternatives') { steps.length=0; break; }
      }
    }
    if (!steps.length) continue;
    const actions = entry.semantics==='ordered' ? [{type:'sequence',steps}] : steps;
    for (const action of actions) {
      const id = 'shortcut-'+(keys.length+1);
      keys.push({id,label,category:'app',action});
      report.included.push({...detail,id,action});
    }
  }
  return profilePages(model.name||model.packageName,keys,grid,report);
}

async function fromStreamDeck({base64,selection,windowsSource},grid) {
  if (typeof base64!=='string' || base64.length>224*1024 || !base64 ||
      Buffer.from(base64,'base64').toString('base64')!==base64) throw Error('Supply a small .streamDeckProfile file as base64.');
  const parsed = await previewStreamDeckProfile(Buffer.from(base64,'base64'));
  if (!Array.isArray(selection??[]) || (selection??[]).some(row=>!parsed.pages.some(page=>page.id===row?.id) ||
    typeof (row.match??'')!=='string' || Object.keys(row).some(k=>!['id','match'].includes(k)))) throw Error('Choose listed pages.');
  const selected = new Map((selection??[]).map(row=>[row.id,{selected:true,match:row.match??''}]));
  if (selected.size!==(selection??[]).length) throw Error('Choose a page only once.');
  const plan = reviewPlan(parsed,{pages:[]},{...grid,windowsSource:windowsSource===true,selection:selected});
  const report = {dependencies:parsed.dependencies,ignoredEntries:parsed.ignoredEntries,omittedDependencies:parsed.omittedDependencies,
    pages:parsed.pages.map((page,i)=>({id:page.id,name:page.name,issues:page.issues,ignoredControllers:page.ignoredControllers,
      fits:plan.pages[i].imported,overflow:plan.pages[i].overflow,selected:!!plan.pages[i].selected})),error:plan.error};
  if (plan.error) return {report};
  return {report,exchange:prepareExchange('profile',{name:parsed.name,...plan.bundle.item})};
}

function fromLastra({data,page}) {
  if (!data || typeof data!=='object' || Array.isArray(data)) throw Error('Supply an exchange document.');
  const result = decodeExchange(JSON.stringify(data));
  if (!page) return {exchange:result,report:{}};
  if (result.bundle.kind!=='profile') throw Error('Choose a page within a profile.');
  return {exchange:prepareExchange('page',result.bundle.item,page),report:{}};
}

function describe({bundle,summary},args,report) {
  const pages = bundle.kind==='profile' ? bundle.item.pages : [bundle.item];
  const embedded = [], external = new Set();
  function walk(value) {
    if (!value || typeof value!=='object') return;
    if (value.type==='sound' && value.file) external.add(value.file);
    if (typeof value.image==='string' && value.image.startsWith('data:image/')) {
      const bytes = Buffer.from(value.image.split(',')[1],'base64');
      embedded.push({bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    }
    for (const child of Object.values(value)) walk(child);
  }
  walk(bundle.item);
  const manifest = {dependencies:summary.dependencies,clips:[...external],images:embedded,removedImages:summary.removedImages,
    grids:pages.map(({id,grid,keys,widgets})=>({id,grid:grid??bundle.item.grid,keys:keys.filter(Boolean).length,widgets:widgets.length}))};
  const result = {source:args.source,status:'review',summary,manifest,report};
  if (args.export===true) result.bundle=bundle;
  return result;
}

async function exchangeProfile(args) {
  const {source,language='en-US',grid={cols:6,rows:3}} = args;
  if (typeof source!=='string' || !Object.hasOwn(fields,source) ||
      Object.keys(args).some(key=>!['source','language','export',...fields[source]].includes(key)) ||
      !['it-IT','en-US'].includes(language) || (args.export!==undefined && typeof args.export!=='boolean') ||
      !grid || !Number.isInteger(grid.cols) || grid.cols<1 || grid.cols>12 || !Number.isInteger(grid.rows) ||
      grid.rows<1 || grid.rows>6 || Object.keys(grid).length!==2) throw Error('Check the exchange source, fields and grid.');
  if (args.page!==undefined && (typeof args.page!=='string' || !args.page)) throw Error('Choose a page ID.');
  if (source==='catalog') return {source,status:'offline',report:{
    templates:profileTemplates(language).map(({id,name,requirements})=>({id,name,requirements})),
    packs:packs.filter(pack=>pack.executables?.length && !pack.windowMode && !pack.pathContains).map(({id,name})=>({id,name})),
  }};
  let converted;
  if (source==='lastra') converted=fromLastra(args);
  if (source==='template') {
    const found = profileTemplates(language).find(item=>item.id===args.id);
    if (!found) throw Error('Choose a bundled template.');
    converted=fromLastra({data:found.profile,page:args.page});
    converted.report={requirements:found.requirements};
  }
  if (source==='pack') converted=fromPack(args.id,language,grid);
  if (source==='powertoys') converted=fromPowerToys(args,grid);
  if (source==='streamDeck') converted=await fromStreamDeck(args,grid);
  const {report,exchange} = converted;
  inspectTree(report);
  const output = exchange ? describe(exchange,args,report) : {source,status:'review-required',report};
  // Legacy clients get text. Modern clients also get structured output.
  if (Buffer.byteLength(JSON.stringify(JSON.stringify(output)))>112*1024) throw Error('Review a smaller page or use the editor for large files.');
  return output;
}

module.exports = {exchangeProfile,inputSchema,outputSchema};
