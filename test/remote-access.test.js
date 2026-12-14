'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {X509Certificate} = require('node:crypto');
const https = require('node:https');
const {generate} = require('../src/main/companion-certificate');
const {configuration} = require('../src/main/connected-data');
const {RemoteAccess,sunshineState,sunshineRequest} = require('../src/main/remote-access');

test('only current-process Sunshine events and unique physical capture coordinates identify a stream',()=>{
  const text = '[2026-03-16 12:00:00.000]: Info: CLIENT CONNECTED\n'+
    '[2026-03-16 12:00:01.000]: Info: Encoder\nCapture size       : 2560x720\nOffset             : 1920x1080';
  const displays = [{x:-1920,y:0,width:1920,height:1080,label:'Other'},
    {x:0,y:1080,width:2560,height:720,label:'XENEON EDGE'}];
  const started = Date.parse('2026-03-16T11:59:59');
  const current = sunshineState(text,started,displays);
  assert.equal(current.state,'connected');
  assert.equal(current.monitor,'XENEON EDGE · 2560×720');
  assert.equal(sunshineState(text,started+2000,displays).state,'unknown');
  assert.equal(sunshineState(text,started,[...displays,displays[1]]).monitor,'2560×720');
  const ended = text+'\n[2026-03-16 12:00:02.000]: Info: CLIENT DISCONNECTED';
  assert.equal(sunshineState(ended,started,displays).state,'offline');
});

test('connection changes, disabled views, cancellation and credential removal prevent disconnect',async()=>{
  for (const id of ['sunshine','tailscale']) {
    for (const outcome of ['cancel','hidden','session','changed','removed','ok']) {
      const state = {active:true,identity:'one',session:1};
      const commands = [];
      const accounts = {generation:1,load:async()=>[{id:'test',data:{token:'private'}}]};
      const read = () => ({state:'connected',identity:state.identity});
      const access = new RemoteAccess({
        active:()=>state.active,session:()=>state.session,accounts,displays:()=>[],stream:read,
        vpn:async action=>{if(action==='disconnect') commands.push(action);return read();},
        request:async (_account,token,allowed)=>{
          assert.ok(allowed());
          if (!token) return {csrf_token:'testToken'};
          commands.push(token);
          return {status:true};
        },
        confirm:async()=>{
          if (outcome==='hidden') state.active=false;
          if (outcome==='session') state.session++;
          if (outcome==='changed') state.identity='two';
          if (outcome==='removed') accounts.generation++;
          return outcome!=='cancel';
        },
      });
      const snapshot = await access.snapshot();
      assert.doesNotMatch(JSON.stringify(snapshot),/private|identity|account/);
      const {revision} = snapshot.rows.find(row=>row.id===id);
      assert.equal((await access.change({action:'disconnect',id,revision})).ok,outcome==='ok',id+' '+outcome);
      assert.equal(commands.length,outcome==='ok'?1:0);
    }
  }
});

test('Sunshine receives credentials only over a certificate-pinned local TLS session',
  {skip:process.platform!=='win32',timeout:20000},async t=>{
    const pair = await generate('127.0.0.1');
    const fingerprint = new X509Certificate(Buffer.from(pair.cert,'base64')).fingerprint256;
    const account = configuration('sunshine',{username:'operator',token:'example only',fingerprint});
    assert.throws(()=>configuration('sunshine',{...account,fingerprint:'invalid'}));
    const calls = [];
    const server = https.createServer({pfx:Buffer.from(pair.pfx,'base64')},(req,res)=>{
      calls.push([req.method,req.url,req.headers['x-csrf-token']]);
      assert.equal(req.headers.authorization,'Basic '+Buffer.from('operator:example only').toString('base64'));
      res.end(JSON.stringify(req.method==='GET'?{csrf_token:'testToken'}:{status:true}));
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    t.after(()=>server.close());
    const {port} = server.address();
    await assert.rejects(sunshineRequest({...account,fingerprint:'incorrect'},null,()=>true,port));
    await assert.rejects(sunshineRequest(account,null,()=>false,port));
    assert.deepEqual(calls,[]);
    const {csrf_token} = await sunshineRequest(account,null,()=>true,port);
    assert.ok((await sunshineRequest(account,csrf_token,()=>true,port)).status);
    assert.deepEqual(calls,[['GET','/api/csrf-token',undefined],['POST','/api/apps/close','testToken']]);
  });
