'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {generateKeyPairSync,sign,X509Certificate} = require('node:crypto');
const https = require('node:https');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const {Companion} = require('../src/main/companion');
const {generate,verified} = require('../src/main/companion-certificate');
const {loadTrust,metadata} = require('../src/main/companion-mcp');

const keys = generateKeyPairSync('rsa',{modulusLength:2048});
const settings = { issuer:'https://issuer.example', clientId:'reader', subject:'desk', deviceId:'test',
  jwk:{ ...keys.publicKey.export({format:'jwk'}),kid:'key1' } };
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

test('paired MCP accepts only explicit trust with a dedicated public signing key',()=>{
  assert.equal(loadTrust(),null);
  for (const bad of [{issuer:'http://issuer.example'},{subject:''},{jwk:{...settings.jwk,d:'private'}},
    {jwk:{...settings.jwk,alg:'HS256'}},{jwk:{...settings.jwk,use:'enc'}}]) {
    assert.equal(loadTrust(JSON.stringify({...settings,...bad})),null);
  }
  assert.equal(loadTrust(JSON.stringify(settings)).deviceId,'test');
});

test('paired MCP over HTTPS exposes only the current projection and fails closed on session changes',
  {skip:process.platform!=='win32',timeout:45000}, async t=>{
    const folder=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-mcp-pair-'));
    const pair=await generate('127.0.0.1');
    const cert=Buffer.from(pair.cert,'base64');
    const identity=verified('127.0.0.1',cert,{pfx:Buffer.from(pair.pfx,'base64')});
    const state={allowed:true,activity:'desk',profile:{pages:[
      {id:'private',apps:['test.exe'],name:'Private',keys:[]},
      {id:'work',name:'Shared',keys:[{label:'Listen',action:{type:'media',key:'playpause'}}]},
    ]}};
    let now=100000;
    const host=new Companion(folder,{context:()=>state,now:()=>now,identity:async()=>identity,port:0,
      run:()=>assert.fail('read-only transport dispatched a command')});
    t.after(()=>{ host.stop();fs.rmSync(folder,{recursive:true,force:true}); });
    await host.start('127.0.0.1');
    const origin=host.origin;
    const options={ca:new X509Certificate(cert).toString(),agent:false};
    const invitation={action:'invite',name:'Tablet',columns:3,grants:['playback','mcp']};
    const code=(await host.edit(invitation)).code;
    const cookie='__Host-lastra='+host.pair(code);
    const id=host.devices[0].id;
    const makeToken=(extra={},header={})=>{
      const claims={iss:settings.issuer,sub:'desk',aud:origin+'/mcp',client_id:'reader',jti:'sample',
        iat:100,exp:300,scope:'lastra:paired:read',...extra};
      const data=encode({alg:'RS256',typ:'at+jwt',kid:'key1',...header})+'.'+encode(claims);
      return 'Bearer '+data+'.'+sign('RSA-SHA256',Buffer.from(data),keys.privateKey).toString('base64url');
    };
    const token=makeToken();
    const read={jsonrpc:'2.0',id:3,method:'resources/read',params:{uri:'lastra://v1/paired/page'}};
    const send=(message=read,headers={},url='/mcp',during)=>new Promise((resolve,reject)=>{
      const req=https.request(origin+url,{...options,method:message?'POST':'GET',headers:{
        Authorization:token,'MCP-Protocol-Version':'2025-11-25','Content-Type':'application/json',
        Accept:'application/json, text/event-stream',...headers,
      }},res=>{
        let data='';
        res.on('data',chunk=>{data+=chunk;});
        res.on('end',()=>resolve({code:res.statusCode,headers:res.headers,body:data&&JSON.parse(data)}));
        res.on('error',reject);
      });
      req.on('error',reject);
      if (during) {
        req.write(' ');
        setTimeout(()=>{during();req.end(JSON.stringify(message));},80);
      } else req.end(message?JSON.stringify(message):undefined);
    });
    const connect=()=>new Promise((resolve,reject)=>{
      https.get(origin+'/events',{...options,headers:{Cookie:cookie}},res=>{
        res.once('data',()=>resolve(res));
        res.on('error',()=>{});
      }).on('error',reject);
    });
    assert.equal((await send()).code,404);
    host.trust=loadTrust(JSON.stringify({...settings,deviceId:id}));
    assert.equal((await send(null,{},metadata)).body.resource,origin+'/mcp');
    assert.equal((await send(null)).code,405);
    assert.equal((await send()).code,403);
    const first=await connect();
    const unauthorized=await send(read,{Cookie:cookie,Authorization:''});
    assert.equal(unauthorized.code,401);
    assert.match(unauthorized.headers['www-authenticate'],/resource_metadata=/);
    for(const claims of [{iss:'other'},{client_id:'other'},{sub:'other'},{aud:origin},{iat:101},{exp:403},{nbf:101}]) {
      assert.equal((await send(read,{Authorization:makeToken(claims)})).code,401);
    }
    for(const header of [{typ:'JWT'},{kid:'other'},{alg:'none'}]) {
      assert.equal((await send(read,{Authorization:makeToken({},header)})).code,401);
    }
    assert.equal((await send(read,{Authorization:token.slice(0,-6)+'xxxxxx'})).code,401);
    assert.equal((await send(read,{Authorization:makeToken({scope:'write'})})).code,403);
    assert.equal((await send(read,{Origin:'https://elsewhere.example'})).code,403);
    assert.equal((await send(read,{'MCP-Protocol-Version':'unknown'})).code,400);
    assert.equal((await send(read,{Accept:'application/json'})).code,406);
    const request=(method,params={})=>send({...read,method,params});
    assert.deepEqual((await request('initialize')).body.result.capabilities,{resources:{}});
    assert.equal((await send({jsonrpc:'2.0',method:'notifications/initialized'})).code,202);
    assert.equal((await request('resources/list')).body.result.resources.length,1);
    assert.equal((await request('tools/call',{name:'surface_action'})).body.error.code,-32601);
    assert.equal((await request('resources/read',{uri:'lastra://v1/deck/profile'})).body.error.code,-32002);
    const snapshot=async()=>JSON.parse((await send()).body.result.contents[0].text);
    assert.deepEqual(Object.keys(await snapshot()).sort(),['buttons','columns','selected']);
    const device=host.devices[0];
    assert.ok(await host.perform(device,{action:'page',page:'page-work',revision:host.content(device).view.revision}));
    assert.deepEqual((await snapshot()).buttons,['Listen']);
    state.activity='other';
    assert.equal((await send()).code,403);
    state.activity='desk';
    state.allowed=false;
    assert.equal((await send()).code,403);
    state.allowed=true;
    assert.equal((await send(read,{},'/mcp',()=>host.hide())).code,403);
    first.destroy();
    assert.equal((await send()).code,403);
    state.profile.pages[1].keys[0].label='Updated';
    await connect();
    assert.deepEqual((await snapshot()).buttons,['Updated']);
    now=301000;
    assert.equal((await send()).code,401);
    const fresh={Authorization:makeToken({iat:301,exp:400})};
    assert.equal((await send(read,fresh)).code,200);
    await host.edit({...invitation,action:'update',id,grants:['playback']});
    await connect();
    assert.equal((await send(read,fresh)).code,403);
    await host.edit({action:'revoke',id});
    assert.equal((await send(read,fresh)).code,403);
  });
