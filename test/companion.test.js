'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {X509Certificate} = require('node:crypto');
const https = require('node:https');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {Companion,localIP} = require('../src/main/companion');
const {generate,verified} = require('../src/main/companion-certificate');
const {NightSchedule} = require('../src/main/night-schedule');

function temp(t) {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-test-surface-'));
  t.after(() => fs.rmSync(folder,{recursive:true,force:true}));
  return folder;
}

const invite = {action:'invite',name:'Phone',columns:3,grants:['playback']};
function fixture(t,identity) {
  const folder = temp(t);
  const calls = [];
  const play = {label:'Play',action:{type:'media',key:'playpause'}};
  const timer = {type:'timer',id:'tea',label:'Tea',durationMs:60000};
  const state = {allowed:true,time:1000,activity:'work',dim:55,profile:{pages:[
    {id:'private',apps:['test.exe'],name:'Private',keys:[play]},
    {id:'desk',name:'Desk',keys:[null,play,{...play,confirm:true},{...play,hold:play.action},
      {label:'Break',action:timer},{label:'Delete',action:{...timer,command:'remove'}},
      {label:'Private',action:{type:'launch',target:'private'}}]},
  ]}};
  const options = {context:()=>state,now:()=>state.time,identity,port:0,
    run:async (action,guard) => { calls.push({action,guard}); return {ok:!guard()}; }};
  const host = new Companion(folder,options);
  t.after(()=>host.stop());
  return {state,host,calls,reload:()=>new Companion(folder,options)};
}

test('pairing is local, scoped, one use and bounded by time and attempts',async t => {
  for (const ip of ['0.0.0.0','172.32.0.2','example.invalid','::1','192.168.256.4']) assert.equal(localIP(ip),false);
  for (const ip of ['192.168.2.3','10.0.0.1','172.31.0.4','127.0.0.1']) assert.equal(localIP(ip),true);
  const {state,host} = fixture(t);
  await assert.rejects(host.edit(invite));
  host.origin = 'fixture';
  await assert.rejects(host.edit({...invite,grants:['launch']}));
  const first = await host.edit(invite);
  for (let i=0;i<5;i++) assert.equal(host.pair('0000000000'),undefined);
  assert.equal(host.pair(first.code),undefined);
  const second = await host.edit(invite);
  state.time += 120000;
  assert.equal(host.pair(second.code),undefined);
  const third = await host.edit(invite);
  state.activity = 'games';
  assert.equal(host.pair(third.code),undefined);
  const last = await host.edit(invite);
  const secret = host.pair(last.code);
  assert.ok(secret);
  assert.equal(host.pair(last.code),undefined);
  assert.equal(fs.readFileSync(host.file,'utf8').includes(secret),false);
  state.time += 30*86400000;
  assert.equal(host.authorize('__Host-lastra='+secret),undefined);
});

test('independent surface layouts, scoped controls, stale presses and persistent revocation',async t => {
  const {state,host,calls,reload} = fixture(t);
  host.origin = 'fixture';
  const phone = '__Host-lastra='+host.pair((await host.edit(invite)).code);
  const tablet = '__Host-lastra='+host.pair((await host.edit({...invite,name:'Tablet',columns:5,grants:['timers']})).code);
  const view = cookie => host.content(host.authorize(cookie))?.view;
  const perform = body => host.perform(host.authorize(phone),body);
  assert.deepEqual(view(phone).pages.map(page=>page.id),['pad','page-desk']);
  assert.deepEqual(view(tablet).buttons,['Break']);
  assert.equal(view(tablet).columns,5);
  const stale = view(phone).revision;
  assert.ok(await perform({action:'page',page:'page-desk',revision:stale}));
  assert.deepEqual(view(phone).buttons,['Play']);
  const press = {action:'press',index:0,nonce:'c'.repeat(32),revision:view(phone).revision};
  assert.equal(await perform({...press,revision:stale}),false);
  assert.equal(await perform({...press,nonce:[press.nonce]}),false);
  assert.ok(await perform(press));
  state.time += 500;
  assert.equal(await perform(press),false);
  assert.deepEqual(calls.map(call=>call.action),[{type:'media',key:'playpause'}]);
  state.allowed = false;
  host.hide();
  assert.ok(calls[0].guard());
  assert.equal(view(phone),undefined);
  state.allowed = true;
  assert.equal(await perform(press),false);
  const id = host.authorize(phone).id;
  await host.edit({action:'toggle',id});
  assert.equal(view(phone),undefined);
  assert.equal(view(tablet).selected,'page-desk');
  await host.edit({action:'toggle',id});
  assert.equal(view(phone).selected,'page-desk');
  const copy = reload();
  assert.ok(!copy.origin);
  assert.equal(copy.authorize(phone).page,'page-desk');
  await host.edit({action:'revoke',id});
  assert.equal(reload().authorize(phone),undefined);
  assert.ok(reload().authorize(tablet));
});

test('peer deck verifies the peer before sending the invitation, reconnects and executes only fresh host keys',
  {skip:process.platform!=='win32',timeout:30000},async t=>{
    const {PeerDeck}=require('../src/main/peer-deck');
    const address='127.0.0.1';
    const keys=await generate(address);
    const identity=verified(address,Buffer.from(keys.cert,'base64'),{pfx:Buffer.from(keys.pfx,'base64')});
    const {host,state,calls}=fixture(t,async()=>identity);
    await host.start(address);
    const folder=temp(t);
    const context={port:host.server.address().port,visible:()=>true,allowed:()=>true,storage:{
      isAsyncEncryptionAvailable:async()=>true,
      encryptStringAsync:async value=>Buffer.from(value).reverse(),
      decryptStringAsync:async bytes=>({result:bytes.reverse().toString()}),
    }};
    const peer=new PeerDeck(folder,context);
    t.after(()=>peer.stop());
    const {code}=await host.edit({...invite,review:true});
    const command={address,fingerprint:identity.fingerprint,code};
    await assert.rejects(peer.pair({...command,fingerprint:Array(32).fill('00').join(':')}));
    assert.equal(host.devices.length,0);
    assert.equal(host.pending.tries,5);
    await peer.pair(command);
    assert.ok(!JSON.stringify(peer.info()).includes(peer.target.cookie));
    assert.ok(!fs.readFileSync(peer.file).includes(peer.target.cookie));
    const copy=new PeerDeck(folder,context);
    t.after(()=>copy.stop());
    await copy.load();
    const view=await copy.snapshot();
    assert.equal(view.status,'ready');
    assert.equal((await copy.change({...view,action:'page',page:'page-desk'})).ok,true);
    const desk=await copy.snapshot();
    assert.deepEqual(desk.buttons,['Play','Play']);
    assert.equal((await copy.change({...view,action:'press',index:0})).ok,false);
    const press=()=>copy.change({...desk,action:'press',index:1});
    assert.equal((await press()).ok,false);
    assert.equal(calls.length,0);
    host.approve=async()=>true;
    state.time+=300;
    await copy.snapshot();
    assert.ok((await press()).ok);
    assert.equal(calls.length,1);
    state.time+=300;
    await copy.snapshot();
    host.approve=async()=>{state.profile.pages[1].keys[2].action={type:'media',key:'next'};return true;};
    assert.equal((await press()).ok,false);
    assert.equal(calls.length,1);
    state.allowed=false;
    assert.equal((await copy.snapshot()).status,'offline');
    state.allowed=true;
    const restored=await copy.snapshot();
    assert.equal(restored.status,'ready');
    state.time+=300;
    host.approve=async()=>{await host.edit({action:'revoke',id:host.devices[0].id});return true;};
    assert.equal((await copy.change({...restored,action:'press',index:0})).ok,false);
    assert.equal(calls.length,1);
    assert.equal((await copy.snapshot()).status,'offline');
    copy.forget();
    assert.equal(fs.existsSync(copy.file),false);
  });

test('HTTPS pairing, origin checks, lock notification and resume on loopback',
  {skip:process.platform !== 'win32',timeout:30000},async t => {
    const pair = await generate('127.0.0.1');
    const cert = Buffer.from(pair.cert,'base64');
    const identity = verified('127.0.0.1',cert,{pfx:Buffer.from(pair.pfx,'base64')});
    const {host,state} = fixture(t,async ()=>identity);
    await host.start('127.0.0.1');
    const origin = host.origin;
    const options = {ca:new X509Certificate(cert).toString(),agent:false};
    let cookie = '';
    function send(url,value,headers={}) {
      const body = Buffer.isBuffer(value) ? value : value ? JSON.stringify(value) : '';
      return new Promise((resolve,reject) => {
        const req = https.request(origin+url,{...options,method:value?'POST':'GET',headers:{
          Origin:origin,Cookie:cookie,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),...headers,
        }},res => {
          let data = '';
          res.on('data',chunk => { data += chunk; });
          res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,data}));
          res.on('error',reject);
        });
        req.on('error',reject);
        req.end(body);
      });
    }
    assert.equal((await send('/')).code,200);
    assert.equal((await send('/unknown')).code,404);
    assert.equal((await send('/view',{})).code,401);
    assert.equal((await send('/view',{long:'a'.repeat(1024)})).code,413);
    const {code} = await host.edit(invite);
    assert.equal((await send('/pair',{code},{Origin:'https://example.invalid'})).code,403);
    assert.equal((await send('/pair',{code},{Host:'127.0.0.1:1'})).code,403);
    const paired = await send('/pair',{code});
    assert.equal(paired.code,204);
    const header = paired.headers['set-cookie'][0];
    assert.match(header,/Secure; HttpOnly; SameSite=Strict; Path=\//);
    cookie = header.split(';')[0];
    assert.equal((await send('/pair',{code})).code,403);
    const view = JSON.parse((await send('/view',{})).data);
    assert.equal(view.dim,55);
    const id = host.devices[0].id;
    const directory = temp(t);
    const incoming = path.join(directory,'incoming.txt');
    const outgoing = path.join(directory,'Caffè.txt');
    fs.writeFileSync(outgoing,'Hello from PC');
    host.files.choose = async () => outgoing;
    host.files.destination = async () => incoming;
    await assert.rejects(host.edit({action:'receive-file',id}));
    await host.edit({...invite,action:'update',id,grants:['files','playback']});
    const details = async () => JSON.parse((await send('/view',{})).data).transfer;
    await host.edit({action:'send-file',id});
    const offered = await details();
    assert.equal(offered.name,'Caffè.txt');
    assert.doesNotMatch(JSON.stringify(offered), /Hello from PC|lastra-test-surface/);
    assert.equal((await send('/download',{token:'bad'})).code,409);
    const response = await send('/download',{token:offered.token});
    assert.equal(response.data,'Hello from PC');
    assert.equal(response.headers['content-disposition'],'attachment');
    assert.equal((await send('/download',{token:offered.token})).code,409);
    await host.edit({action:'receive-file',id});
    const {token} = await details();
    const headers = {'Content-Type':'application/octet-stream','X-Lastra-Transfer':token,'X-Lastra-Name':'note.txt'};
    const body = Buffer.from('Hello from phone');
    assert.equal((await send('/upload',body,{...headers,Origin:'https://example.invalid'})).code,403);
    assert.equal((await send('/upload',body,{...headers,'X-Lastra-Name':'..%2Fnote.txt'})).code,409);
    assert.equal((await send('/upload',body,headers)).code,204);
    assert.equal((await send('/upload',body,headers)).code,409);
    assert.equal((await details()).state,'received');
    assert.equal(fs.existsSync(incoming),false);
    await host.edit({action:'save-file',token,id});
    assert.equal(fs.readFileSync(incoming,'utf8'),body.toString());
    assert.equal(await details(),undefined);
    view.revision = JSON.parse((await send('/view',{})).data).revision;
    assert.equal((await send('/control',{action:'press',index:0,revision:view.revision,nonce:'1'.repeat(32)})).code,204);
    await new Promise((resolve,reject) => {
      https.get(origin+'/events',{...options,headers:{Cookie:cookie,Origin:origin}},res=>{
        let data = '';
        res.on('data',chunk=>{
          data += chunk;
          if (state.allowed) { state.allowed = false; host.hide(); }
        });
        res.on('end',()=>resolve(data));
        res.on('error',reject);
      }).on('error',reject);
    }).then(data=>assert.match(data,/Phone[\s\S]*data: clear/));
    assert.equal((await send('/view',{})).code,423);
    state.allowed = true;
    assert.equal((await send('/view',{})).code,200);
  });

test('file slots are device-specific, short-lived, revocable and cannot overwrite a file',async t=>{
  const {host,state} = fixture(t);
  host.origin = 'fixture';
  const register = async name => host.authorize('__Host-lastra='+host.pair((await host.edit({
    ...invite,name,grants:['files']})).code));
  const first = await register('One'), second = await register('Two');
  const id = first.id;
  const {validName,LIMIT} = require('../src/main/companion-files');
  for (const name of ['../test.jpg','test.exe','photo.jpg.lnk','CON.txt','a:b.txt','x\\y.txt','a\u202eb.pdf','aux .txt']) {
    assert.equal(validName(name),false,name);
  }
  const file = path.join(temp(t),'existing.txt');
  fs.writeFileSync(file,'keep me');
  host.files.destination = async () => file;
  await host.edit({action:'receive-file',id});
  const {token} = host.content(first).view.transfer;
  const payload = (length = 1) => ({headers:{'x-lastra-transfer':token,'x-lastra-name':'one.txt','content-length':length},
    async *[Symbol.asyncIterator]() {yield Buffer.from('A');}});
  assert.equal(host.content(second).view.transfer,undefined);
  assert.equal(await host.files.upload(second,payload()),false);
  assert.equal(await host.files.upload(first,payload(LIMIT+1)),false);
  assert.equal(await host.files.upload(first,payload()),true);
  await assert.rejects(host.edit({action:'save-file',id,token}));
  assert.equal(fs.readFileSync(file,'utf8'),'keep me');
  state.time += 120000;
  assert.equal(host.content(first).view.transfer,undefined);
  await host.edit({action:'receive-file',id});
  assert.notEqual(host.content(first).view.transfer.token,token);
  assert.equal(await host.files.upload(first,payload()),false);
  await host.edit({action:'revoke',id});
  assert.equal(host.files.slot,null);
  await host.edit({action:'receive-file',id:second.id});
  const upload = payload();
  upload.headers['x-lastra-transfer'] = host.content(second).view.transfer.token;
  const pending = host.files.upload(second,upload);
  host.hide();
  assert.equal(await pending,false);
  assert.equal(host.files.slot,null);
});

test('night schedule only dims with consent, restores the same display and respects manual overrides',async t=>{
  const file = path.join(temp(t),'night.json');
  let hour = 22,available = true,percent = 85,identity = 'screen';
  const writes = [];
  const backlight = {reviews:new Map(),invalidate(){this.reviews.clear();},
    async read(scope) { this.reviews.set(scope,{identity}); return {ok:true,percent,token:'test'}; },
    async change(token,value,{scope,allowed}) {
      assert.equal(token,'test');
      assert.equal(scope,'night');
      assert.ok(allowed());
      writes.push(value);
      percent = value;
      return {ok:true,percent};
    }};
  const create = () => {
    const schedule = new NightSchedule(file,{backlight,notify(){},now:()=>new Date(2026,1,1,hour),available:()=>available});
    t.after(()=>schedule.dispose());
    return schedule;
  };
  let schedule = create();
  assert.equal(schedule.night,false);
  const settings = {...schedule.settings,enabled:true};
  await assert.rejects(schedule.configure({...settings,end:22}));
  await schedule.configure(settings);
  assert.equal(schedule.apply({screenDim:100}).screenDim,55);
  assert.equal(schedule.apply({screenDim:35}).screenDim,35);
  assert.deepEqual(writes,[]);
  await schedule.configure({...settings,hardware:true});
  await schedule.sync();
  assert.deepEqual(writes,[30]);
  schedule.dispose();
  schedule = create();
  hour = 7;
  available = false;
  await schedule.sync();
  assert.equal(percent,30);
  available = true;
  await schedule.sync();
  assert.equal(percent,85);
  hour = 23;
  await schedule.sync();
  percent = 48;
  hour = 9;
  await schedule.sync();
  assert.equal(percent,48);
  hour = 0;
  await schedule.sync();
  identity = 'replacement';
  await schedule.configure({...settings,enabled:false});
  assert.deepEqual(writes,[30,85,30,30]);
});
