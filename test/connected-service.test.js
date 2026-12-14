'use strict';

const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {ConnectedService}=require('../src/main/connected-service');
const {configuration,request}=require('../src/main/connected-data');

const token='access-token-fixture';
const storage={
  isAsyncEncryptionAvailable:async()=>true,
  encryptStringAsync:async text=>Buffer.from(text).reverse(),
  decryptStringAsync:async data=>({result:data.reverse().toString()}),
};
function fixture(t,kind,reply) {
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'lastra-account-'));
  const opened=[],calls=[];
  let now=Date.UTC(2026,1,1);
  const service=new ConnectedService(kind,folder,{storage,allowed:()=>true,now:()=>now,openExternal:url=>opened.push(url),
    fetcher:async(url,options)=>{
      calls.push({url,options});
      assert.equal(options.redirect,'error');
      assert.equal(options.credentials,'omit');
      assert.ok(options.headers.Authorization.includes(token));
      const data=await reply(new URL(url),options);
      return data===null?new Response(null,{status:204}):Response.json(data,{headers:{'x-oauth-scopes':'search:read'}});
    }});
  t.after(()=>{service.clear();fs.rmSync(folder,{recursive:true,force:true});});
  async function add(values={}) {
    const [{id}]=await service.edit({action:'add',name:'Demo',token,...values});
    assert.ok(!fs.readFileSync(service.file,'utf8').includes(token));
    assert.deepEqual(await service.edit({action:'list'}),[{name:'Demo',id}]);
    assert.deepEqual((await service.snapshot()).accounts,[{name:'Demo',id}]);
    return id;
  }
  return {service,add,opened,calls,expire:()=>{now+=91000;}};
}

test('Slack reads only on demand, keeps saved channels and query, limits permalinks and expires cards',async t=>{
  const {service,add,calls,opened,expire}=fixture(t,'slack',url=>url.pathname.endsWith('auth.test')
    ?{ok:true,team_id:'T123456',user_id:'U123456',team:'Workspace',user:'Ada'}
    :{ok:true,messages:{matches:[
      {text:'message',username:'Ben',permalink:'https://w.slack.com/archives/C123456/p123'},
      {text:'blocked-slack-result',permalink:'https://example.test/archives/a'},
    ]}});
  const account=await add({channels:'C123456, C123456',search:'in:team hello'});
  assert.equal(calls.length,0);
  assert.ok((await service.change({action:'read',account})).ok);
  assert.equal(new URL(calls[1].url).searchParams.get('query'),'in:team hello');
  const data=await service.snapshot();
  assert.equal(data.account,'Workspace · Ada · search:read');
  assert.equal(data.items.length,3);
  assert.equal(data.items[1].name,'#C123456');
  assert.doesNotMatch(JSON.stringify(data),/access-token|https:|in:team|blocked-slack-result/);
  const open={action:'open',account,item:data.items[2].id};
  assert.ok(!(await service.change({...open,account:'unrelated'})).ok);
  assert.ok((await service.change(open)).ok);
  assert.deepEqual(opened,['https://w.slack.com/archives/C123456/p123']);
  expire();
  assert.ok(!(await service.change(open)).ok);
  assert.equal((await service.snapshot()).items,undefined);
});

test('Microsoft Graph selects calendars and the next valid meeting without reading subjects or messages',async t=>{
  const {service,add,calls,opened}=fixture(t,'microsoft365',url=>{
    if (url.pathname.endsWith('/calendars')) return {value:[{name:'Work',id:'A/1='},{name:'Other',id:'B'}]};
    if (url.pathname.endsWith('/inbox')) return {unreadItemCount:5};
    const early=url.pathname.includes('/B/');
    const event={subject:'secret',start:{dateTime:'2026-02-01T0'+(early?1:2)+':00:00'},end:{dateTime:'2026-02-01T03:00:00'},
      onlineMeeting:{joinUrl:early?'https://teams.microsoft.com/l/meetup-join/demo':'https://example.test'}};
    return {value:[{...event,isCancelled:true,start:{dateTime:'2026-02-01T00:01:00'}},event]};
  });
  const calendars=await service.edit({action:'calendars',token});
  const account=await add({mail:true,calendars:calendars.map(c=>c.id)});
  assert.ok((await service.change({action:'read',account})).ok);
  assert.match(calls[1].url,/A%2F1%3D\/calendarView/);
  assert.ok(calls.every(({url})=>!url.includes('subject') && !url.includes('/messages')));
  const result=await service.snapshot();
  assert.equal(result.unread,5);
  assert.equal(result.items[0].name,'Next meeting');
  assert.equal(result.items[0].time,Date.UTC(2026,1,1,1));
  assert.ok((await service.change({account,item:result.items[0].id,action:'open'})).ok);
  assert.deepEqual(opened,['https://teams.microsoft.com/l/meetup-join/demo']);
  await service.edit({action:'remove',id:account});
  assert.equal((await service.snapshot()).status,'setup');
  assert.ok(!(await service.change({account,item:result.items[0].id,action:'open'})).ok);
});

test('Jellyfin rechecks session, current media and paused state before one-shot controls',async t=>{
  const session={Id:'a'.repeat(32),Client:'Web',DeviceName:'TV',SupportsRemoteControl:true,
    NowPlayingItem:{Id:'b'.repeat(32),Name:'Episode',RunTimeTicks:100},PlayState:{IsPaused:true,PositionTicks:35}};
  const {service,add,calls}=fixture(t,'jellyfin',(url,options)=>options.method==='POST'?null:
    url.pathname.endsWith('/Me')?{Id:'c'.repeat(32)}:[session]);
  const account=await add({server:'https://media.example:8096',controls:true});
  async function command() {
    assert.ok((await service.change({action:'read',account})).ok);
    const [item]=(await service.snapshot()).items;
    assert.equal(item.detail,'Web · TV · 35%');
    assert.equal(item.control,'Resume');
    return {action:'control',account,item:item.id};
  }
  const old=await command();
  session.NowPlayingItem.Id='d'.repeat(32);
  assert.ok(!(await service.change(old)).ok);
  const current=await command();
  assert.ok((await service.change(current)).ok);
  assert.ok(!(await service.change(current)).ok);
  assert.equal(calls.filter(({options})=>options.method==='POST').length,1);
  assert.equal(calls.at(-1).url,'https://media.example:8096/Sessions/'+session.Id+'/Playing/Unpause');
});

test('Jellyfin read-only account never exposes playback commands',async t=>{
  const {service,add,calls}=fixture(t,'jellyfin',url=>url.pathname.endsWith('/Me')?{Id:'a'.repeat(32)}:
    [{Id:'b'.repeat(32),NowPlayingItem:{Id:'c'.repeat(32)},SupportsRemoteControl:true,PlayState:{IsPaused:false}}]);
  const account=await add({server:'https://media.test'});
  await service.change({action:'read',account});
  const [item]=(await service.snapshot()).items;
  assert.equal(item.control,undefined);
  assert.ok(!(await service.change({action:'control',account,item:item.id})).ok);
  assert.equal(calls.length,2);
});

test('locked deck cancels reads, drops private output and denies account changes',async t=>{
  let started;
  const waiting=new Promise(resolve=>{started=resolve;});
  const {service,add}=fixture(t,'slack',(_url,{signal})=>new Promise((resolve,reject)=>{
    signal.addEventListener('abort',()=>reject(Error(token)),{once:true});
    started();
  }));
  const account=await add();
  const reading=service.change({action:'read',account});
  await waiting;
  service.allowed=()=>false;
  service.clear();
  assert.equal((await reading).ok,false);
  assert.deepEqual(await service.snapshot(),{status:'blocked'});
  await assert.rejects(service.edit({action:'list'}));
});

test('Twitch checks identity, scope, confirmation, single use and the same stream before adding a marker',async t=>{
  let stream='78',scope=true;
  const {service,calls,add}=fixture(t,'twitch',(url,options)=>{
    if (url.hostname==='id.twitch.tv') return {user_id:'42',client_id:'app',login:'channel',scopes:scope?['channel:manage:broadcast']:[]};
    assert.equal(url.hostname,'api.twitch.tv');
    assert.equal(options.headers['Client-Id'],'app');
    if (url.pathname==='/helix/streams') return {data:[{id:stream,user_id:'42',title:'Demo'}]};
    if (options.method==='POST') return {data:[{id:'created'}]};
    return {data:[{videos:[{video_id:'123',markers:[{description:'Intro',position_seconds:5}]}]}]};
  });
  const account=await add({markers:true});
  async function read() {
    assert.ok((await service.change({action:'read',account})).ok);
    return service.snapshot();
  }
  async function review() {
    const data=await read();
    assert.equal(data.live,true);
    assert.ok(data.items[0].marker);
    assert.equal(data.items[2].detail,'Intro');
    const command={account,action:'marker',item:data.items[0].id};
    return {...command,confirm:(await service.change(command)).confirm};
  }
  const stale=await review();
  stream='91';
  assert.equal((await service.change(stale)).ok,false);
  const grant=await review();
  assert.ok(grant.confirm);
  assert.equal((await service.change(grant)).ok,true);
  assert.equal((await service.change(grant)).ok,false);
  const posts=calls.filter(item=>item.options.method==='POST');
  assert.equal(posts.length,1);
  assert.deepEqual(JSON.parse(posts[0].options.body),{user_id:'42',description:'Lastra'});
  scope=false;
  assert.ok(!(await read()).items[0].marker);
});

test('YouTube live reads chat only on request, respects the polling interval and delegates playback without tokens',async t=>{
  const video='123456789ab',players=[];
  const {service,add,calls}=fixture(t,'youtube-live',url=>{
    assert.equal(url.hostname,'www.googleapis.com');
    if (url.pathname.endsWith('/videos')) return {items:[{id:video,snippet:{title:'Title',channelId:'channel',channelTitle:'Studio',
      liveBroadcastContent:'live'},liveStreamingDetails:{activeLiveChatId:'chat'}}]};
    return {pollingIntervalMillis:12000,items:[{snippet:{type:'textMessageEvent',displayMessage:'Hello'},authorDetails:{displayName:'Sam'}}]};
  });
  const account=await add({video,chat:true});
  service.player=entry=>{players.push(entry);return {ok:true};};
  service.preview=async()=>({ok:true,image:'fixture'});
  const read={account,action:'read'};
  assert.ok((await service.change(read)).ok);
  const result=await service.snapshot();
  assert.equal(result.chat,'connected');
  assert.equal(result.items[2].detail,'Hello');
  assert.ok((await service.change({account,action:'player',item:result.items[0].id})).ok);
  assert.equal(players[0].external,'https://www.youtube.com/watch?v='+video);
  assert.doesNotMatch(JSON.stringify(players),/access-token/);
  assert.equal((await service.change({account,action:'preview'})).image,'fixture');
  await service.change(read);
  assert.equal(calls.filter(item=>item.url.includes('/liveChat/')).length,1);
  service.clear();
  assert.equal((await service.change({account,action:'preview'})).ok,false);
});

test('Twitch chat only samples messages for its channel, never posts, closes and respects cancellation',async()=>{
  const {chat}=require('../src/main/live-broadcast');
  const sent=[];
  let closed=0;
  class Socket {
    constructor(url) {
      assert.equal(url,'wss://irc-ws.chat.twitch.tv:443/');
      queueMicrotask(()=>{
        this.onopen();
        const lines=['PING :tmi.twitch.tv',':other!test PRIVMSG #ignored :no'];
        for (let i=0;i<10;i++) lines.push(':user!test PRIVMSG #studio :hello '+i);
        this.onmessage({data:lines.join('\r\n')});
      });
    }
    send(text) {sent.push(text);}
    close() {closed++;}
  }
  const controller=new AbortController();
  const messages=await chat(Socket,'studio',token,controller.signal);
  assert.equal(messages.length,8);
  assert.equal(messages[0].text,'hello 0');
  assert.equal(closed,1);
  assert.deepEqual(sent.map(row=>row.split(' ')[0]),['PASS','NICK','JOIN','PONG']);
  const pending=chat(Socket,'studio',token,controller.signal);
  controller.abort();
  await assert.rejects(pending);
  assert.equal(closed,2);
});

test('refuses unprotected credentials, non-origin servers, malformed inputs and oversized payloads',async t=>{
  const {service,add}=fixture(t,'slack',()=>null);
  service.storage={isAsyncEncryptionAvailable:async()=>false};
  await assert.rejects(add());
  assert.equal(fs.existsSync(service.file),false);
  for (const server of ['http://example.test','https://me@example.test','https://example.test/a','https://example.test?test'])
    assert.throws(()=>configuration('jellyfin',{token,server}));
  assert.throws(()=>configuration('slack',{token,channels:'../demo'}));
  assert.throws(()=>configuration('microsoft365',{token,calendars:['a','b','c','d','e']}));
  await assert.rejects(request(async()=>new Response('x'.repeat(2100000)),'slack',{token},'/auth.test',new AbortController().signal),/too large/);
});
