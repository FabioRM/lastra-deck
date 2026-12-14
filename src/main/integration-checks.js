'use strict';

const fs = require('node:fs');
const {randomUUID} = require('node:crypto');
const {writeAtomic} = require('./write-atomic');
const {normalizeChatGptLinks} = require('./app-view-chatgpt');

function existing(file,empty) {
  try {
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 65536) throw Error();
    return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
  } catch (error) {
    if (error.code === 'ENOENT') return empty;
    throw error;
  }
}

function addProject(file,name,url) {
  const config = existing(file,{version:1,links:[]});
  const links = normalizeChatGptLinks(config);
  const [next] = normalizeChatGptLinks({version:1,links:[{id:randomUUID(),name,url}]});
  if (links.some(link=>link.url===next.url)) return 'duplicate';
  config.links.push({id:next.id,name:next.name,url:next.url});
  normalizeChatGptLinks(config);
  const text = JSON.stringify(config,null,2)+'\n';
  if (Buffer.byteLength(text)>65536) throw Error();
  writeAtomic(file,text);
  return 'saved';
}

function configureSpotify(account,clientId) {
  if (typeof clientId !== 'string' || !/^[a-f0-9]{32}$/i.test(clientId)) return 'invalid';
  const config = existing(account.file,{version:1,clientId:''});
  if (config.version!==1 || config.clientId!=='') return 'existing';
  writeAtomic(account.file,JSON.stringify({...config,clientId},null,2)+'\n');
  return account.readSettings().state==='ready' ? 'saved' : 'failed';
}

// Separate from passive observations. Allow only specific provider operations,
// never pass through an arbitrary provider command or return provider data.
function integrationChecks({obs,spotify,services,audio,providers,allowed,now=Date.now}) {
  const checks = {
    async obs() {
      if (!obs.session || obs.session.switching) return false;
      const session = obs.session;
      await obs.refresh();
      return session===obs.session && obs.view.status==='connected';
    },
    async spotify() {
      await spotify.snapshot({refresh:true});
      const {sample,state} = spotify.session;
      return state==='connected' && sample?.devices?.state==='ready' && now()-sample.sampledAt<15000;
    },
    async audio() {
      const reading = audio.read();
      return Boolean(reading.output || reading.microphone || reading.inputs?.length);
    },
    async vscode() {
      const report = await providers.vscode.snapshot();
      return report.status==='ready' && report.sessions?.length>0;
    },
    async claude() {
      const report = await providers.claude.sessions();
      return report.status==='ready' && report.sessions?.length>0;
    },
    async chatgpt() { return providers.chatgpt.readLinks().length>0; },
    async services() { return services.testCurrent(); },
  };
  let busy = false,until = 0;
  return async command=>{
    if (!allowed()) return 'blocked';
    if (busy) return 'busy';
    const {provider,action} = command ?? {};
    if (typeof provider!=='string' || !Object.hasOwn(checks,provider)) return 'invalid';
    busy = true;
    try {
      if (action==='test') {
        if (now()<until) return 'busy';
        until = now()+2000;
        const ready = await checks[provider]();
        return allowed() && ready ? 'passed' : 'failed';
      }
      if (provider==='spotify' && action==='configure') return configureSpotify(spotify,command.clientId);
      if (provider==='spotify' && action==='connect') {
        const result = await spotify.change({action:'account-connect'});
        return result.ok ? 'authorizing' : 'failed';
      }
      if (provider==='chatgpt' && action==='add') return addProject(providers.chatgpt.file,command.name,command.url);
      return 'invalid';
    } catch { return action==='test' ? 'failed' : 'invalid'; }
    finally { busy = false; }
  };
}

module.exports = {integrationChecks};
