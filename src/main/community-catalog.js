'use strict';

const {createHash, createPublicKey, verify} = require('node:crypto');
const path = require('node:path');
const {prepareExchange, decodeExchange} = require('./profile-exchange');
const {exchangeProfile} = require('./mcp-exchange');

const prefix = 'lastra-community-v1';
function unpack(text) {
  if (typeof text!=='string' || Buffer.byteLength(text)>1024*1024) throw Error('Choose a catalog file up to 1 MiB.');
  const raw = JSON.parse(text.replace(/^\uFEFF/,''));
  if (raw?.format!==prefix) {
    if (['signature','publicKey','payload'].some(field=>Object.hasOwn(raw??{},field))) throw Error('Invalid publisher signature.');
    return {contents:text};
  }
  try {
    const {publicKey,signature,payload}=raw;
    if (Object.keys(raw).length!==4 || typeof payload!=='string' || typeof publicKey!=='string' ||
        typeof signature!=='string' || !/^[a-f0-9]{64}$/.test(publicKey) || !/^[a-f0-9]{128}$/.test(signature)) throw Error();
    const key = Buffer.from(publicKey,'hex');
    const signer = createPublicKey({format:'der',type:'spki',key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),key])});
    if (!verify(null,Buffer.from(prefix+'\n'+payload),signer,Buffer.from(signature,'hex'))) throw Error();
    return {contents:payload,fingerprint:createHash('sha256').update(key).digest('hex')};
  } catch { throw Error('Invalid publisher signature.'); }
}

function missingDependencies(deps, {obs,feeds,workspaces,windows}) {
  const missing=[], unknown=[];
  const providers=deps.providers??[];
  if (providers.some(name=>/^obs\b/i.test(name)) || deps.obsScenes?.length) {
    if (!obs?.enabled) missing.push('OBS WebSocket');
    else if (obs.view.status!=='connected') unknown.push('OBS WebSocket');
    else for (const scene of deps.obsScenes??[]) if (!obs.view.scenes.includes(scene)) missing.push('OBS · '+scene);
  }
  if (providers.some(name=>/^weather\b/i.test(name))) {
    const {weather,enabled}=feeds.settings();
    if (!enabled || weather.latitude==null || weather.longitude==null ||
        (weather.provider==='openweather' && !weather.hasKey)) missing.push('Weather');
  }
  if (deps.workspaces?.length) {
    try {
      const known=new Set(workspaces.entries().map(item=>item.id));
      for (const id of deps.workspaces) if (!known.has(id)) missing.push(id);
    } catch { unknown.push(...deps.workspaces); }
  }
  if (deps.applications?.length) {
    try {
      const running=new Set(windows().list(item=>deps.applications.some(app=>app.toLowerCase()===path.win32.basename(item.path||'').toLowerCase()),false).map(item=>path.win32.basename(item.path||'').toLowerCase()));
      for (const app of deps.applications) if (!running.has(app.toLowerCase())) unknown.push(app);
    } catch { unknown.push(...deps.applications); }
  }
  return {missing,unknown};
}

async function communityCatalog(request,provider,context) {
  const {source,id,language='en-US',text,grants}=request;
  if (source==='catalog') return (await exchangeProfile({source,language})).report;
  let bundle,summary,fingerprint,report={};
  if (source==='file') {
    const opened=unpack(text);
    fingerprint=opened.fingerprint;
    const raw=JSON.parse(opened.contents.replace(/^\uFEFF/,''));
    if (raw?.schemaVersion!==undefined || raw?.supported_devices!==undefined) {
      const {review,error}=await provider.inspect(opened.contents,grants);
      if (!review) throw Error(error);
      const providers=review.manifest.capabilities;
      return {type:'widget',name:review.manifest.name,fingerprint,review,
        ...missingDependencies({providers},context)};
    }
    ({bundle,summary}=decodeExchange(opened.contents));
  } else if (source==='template' || source==='pack') {
    ({bundle,summary,report}=await exchangeProfile({source,id,language,export:true}));
    if (!bundle) throw Error('No supported keys.');
  } else throw Error('Unknown catalog source.');
  // Make standalone copies so references never resolve against unrelated draft bindings.
  const pages = bundle.kind==='page' ? [bundle.item] :
    bundle.item.pages.map(page=>prepareExchange('page',bundle.item,page.id).bundle.item);
  if (Buffer.byteLength(JSON.stringify(pages))>2*1024*1024) throw Error('Choose a smaller catalog entry.');
  return {type:source,name:summary.name,pages,summary,fingerprint,report,
    ...missingDependencies(summary.dependencies,context)};
}

module.exports={communityCatalog,unpack,missingDependencies};
