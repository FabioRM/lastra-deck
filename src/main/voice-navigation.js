'use strict';

const path=require('node:path');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {compileDotNetHelper}=require('./dotnet-helper');

const phrases={
  en:{keys:'show keys',dashboard:'show dashboard',stats:'show statistics',feeds:'show feeds',aquarium:'show aquarium',
    obs:'show production',apps:'show apps',emoji:'show emoji',next:'next page',previous:'previous page',home:'first page',
    one:'key one',two:'key two',three:'key three',four:'key four',five:'key five',six:'key six'},
  it:{keys:'mostra tasti',dashboard:'mostra riepilogo',stats:'mostra statistiche',feeds:'mostra notizie',aquarium:'mostra acquario',
    obs:'mostra produzione',apps:'mostra applicazioni',emoji:'mostra emoji',next:'pagina successiva',previous:'pagina precedente',home:'prima pagina',
    one:'tasto uno',two:'tasto due',three:'tasto tre',four:'tasto quattro',five:'tasto cinque',six:'tasto sei'},
};

async function prepare(cache,signal) {
  const ref=path.join(process.env.SystemRoot||'C:\\Windows','Microsoft.NET','assembly','GAC_MSIL','System.Speech',
    'v4.0_4.0.0.0__31bf3856ad364e35','System.Speech.dll');
  return compileDotNetHelper({cache,signal,source:path.join(__dirname,'voice-navigation.cs'),exeName:'LastraVoice.exe',
    args:['/target:exe','/optimize+','/r:'+ref]});
}

class VoiceNavigation {
  constructor({cache,allowed,ready,platform=process.platform,compile=prepare,launch=spawn}) {
    Object.assign(this,{cache,allowed,ready,platform,compile,launch});
  }
  stop() {this.session?.finish({status:'cancelled'});}
  request({action,token,language}={}) {
    if (action==='stop') {
      if (token===this.session?.token) this.stop();
      return {status:'stopped'};
    }
    if (action!=='start' || this.platform!=='win32' || this.session || !this.allowed() ||
        !['en','it'].includes(language) || typeof token!=='string' || !/^[a-zA-Z0-9-]{1,60}$/.test(token)) {
      return {status:'unavailable'};
    }
    const grammar=Object.entries(phrases[language]);
    return new Promise(resolve=>{
      const controller=new AbortController();
      const session=this.session={token,finish};
      const current=()=>this.session===session && this.allowed();
      const timeout=setTimeout(()=>finish({status:'timeout'}),10000);
      const guard=setInterval(()=>{if (!current()) finish({status:'cancelled'});},150);
      const owner=this;
      function finish(result) {
        if (owner.session!==session) return;
        owner.session=null;
        controller.abort();
        clearInterval(guard);clearTimeout(timeout);
        session.reader?.close();
        session.child?.kill();
        resolve(result);
      }
      const fail=()=>finish({status:'unavailable'});
      void this.compile(this.cache,controller.signal).then(exe=>{
        if (!current()) return finish({status:'cancelled'});
        const child=session.child=this.launch(exe,[language,'hold'],{windowsHide:true,stdio:['pipe','pipe','ignore']});
        child.on('error',fail);
        child.stdin.on('error',fail);
        child.stdout.on('error',fail);
        child.on('close',()=>finish({status:'empty'}));
        session.reader=createInterface({input:child.stdout});
        session.reader.on('line',line=>{
          if (!current()) return finish({status:'cancelled'});
          if (line==='listening') {session.ready=true;this.ready(token);return;}
          if (line==='missing') return finish({status:'missing'});
          if (session.ready && /^\d{1,2}$/.test(line) && grammar[Number(line)]) {
            const [intent,label]=grammar[Number(line)];
            return finish({status:'recognized',intent,label});
          }
          fail();
        });
        child.stdin.end(Buffer.from(grammar.map(pair=>pair[1]).join('|')).toString('base64')+'\nstart\n');
      }).catch(fail);
    });
  }
}

module.exports={VoiceNavigation,phrases,prepare};
