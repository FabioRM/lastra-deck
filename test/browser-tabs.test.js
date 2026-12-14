'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {setTimeout:sleep} = require('node:timers/promises');
const {once} = require('node:events');
const fs = require('node:fs');
const vm = require('node:vm');
const {WebSocket} = require('ws');
const {site,tabBridge} = require('../extensions/lastra-tabs/tabs');
const {BrowserTabs,project} = require('../src/main/browser-tabs');

function fixture() {
  const calls = [];
  const allowed = new Set(['https://news.example']);
  const rows = [
    {id:1,windowId:5,url:'https://private.example/secret',active:true,title:'Secret'},
    {id:2,windowId:7,url:'https://news.example/article?token=redacted',active:true,title:'Headlines',audible:true},
    {id:3,windowId:5,url:'https://news.example/other',pinned:true,incognito:true},
  ];
  const api = {
    tabs:{query:async () => rows,update:async (id,props) => {
      calls.push({id,...props});
      return rows.find(t => t.id === id);
    },create:async request => calls.push(request)},
    windows:{getLastFocused:async () => ({id:5}),update:async (id,props) => calls.push({id,...props})},
  };
  return {api,rows,calls,allowed,bridge:tabBridge(api,allowed,() => true)};
}

test('sharing is limited to selected HTTPS origins and excludes credentials, pending navigations and private tabs',async () => {
  const {bridge} = fixture();
  for (const url of ['https://me:pass@news.example','chrome://settings','file:///c:/','http://news.example','invalid']) {
    assert.equal(site({url}),undefined);
  }
  assert.equal(site({url:'https://news.example',pendingUrl:'https://other.example'}),undefined);
  const state = await bridge.scan();
  assert.deepEqual(state.tabs.map(tab => tab.id),[2]);
  assert.doesNotMatch(JSON.stringify(state),/secret|private|article|token/i);
  assert.throws(() => project({...state,tabs:[{...state.tabs[0],origin:'https://news.example/private'}]}));
  assert.throws(() => project({...state,tabs:state.tabs.concat(state.tabs)}));
});

test('both active and target identity are rechecked on every request, including the origin of a background tab',async () => {
  for (const mutate of [rows => rows[0].id++,rows => rows[0].url += '/other',rows => rows[1].url = 'https://other.example',
    rows => rows[1].id++,rows => rows[1].incognito = true,rows => rows[1].windowId++]) {
    const {bridge,calls,rows} = fixture();
    const {revision} = await bridge.scan();
    mutate(rows);
    assert.equal(await bridge.apply({revision,id:2,action:'switch'}),false);
    assert.deepEqual(calls,[]);
  }
});

test('only tab commands are accepted and the extension opens the selected origin without path or query',async () => {
  const {bridge,calls} = fixture();
  for (const action of ['switch','mute','open','script']) {
    const {revision} = await bridge.scan();
    const command = {revision,action,id:2,url:'https://elsewhere.example'};
    assert.equal(await bridge.apply(command),action !== 'script');
    assert.equal(await bridge.apply(command),false);
  }
  assert.deepEqual(calls,[{id:2,active:true},{id:7,focused:true},{id:2,muted:true},{url:'https://news.example/'}]);
});

test('real loopback pairing rejects web origins, authenticates the extension, dispatches and clears on lock',async t => {
  let session = 1;
  const provider = new BrowserTabs({session:() => session,available:() => true});
  t.after(() => provider.stop());
  await provider.change({action:'pair'});
  const {code} = await provider.snapshot();
  const url = 'ws://127.0.0.1:' + code.split('-')[0] + '/tabs';
  const web = new WebSocket(url,{origin:'https://news.example'});
  const [error] = await once(web,'error');
  assert.match(error.message,/401/);
  const {api,calls} = fixture();
  const nodes = {form:{},status:{},stop:{},code:{value:code},sites:{
    querySelectorAll:() => [{value:'https://news.example'}],append() {},
  }};
  const document = {getElementById:name => nodes[name],querySelector:name => nodes[name],
    createElement:() => ({append() {}})};
  const browser = vm.createContext({chrome:api,site,tabBridge,document,crypto,TextEncoder,
    WebSocket:class extends WebSocket {
      constructor(address) { super(address,{origin:'chrome-extension://' + 'a'.repeat(32)}); }
    }});
  vm.runInContext(fs.readFileSync(require.resolve('../extensions/lastra-tabs/pair.js'),'utf8'),browser);
  nodes.form.onsubmit({preventDefault() {}});
  for (let i=0;i<100 && !provider.socket;i++) await sleep(20);
  const state = await provider.snapshot();
  assert.equal(state.status,'ready');
  assert.equal(state.tabs[0].windowId,undefined);
  assert.equal(provider.code,null);
  await provider.change({action:'mute',revision:state.revision,id:2});
  await assert.rejects(provider.change({action:'mute',revision:state.revision,id:2}));
  assert.deepEqual(calls,[{id:2,muted:true}]);
  session++;
  assert.equal((await provider.snapshot()).status,'setup');
  assert.equal(provider.state,null);
  assert.equal(provider.server,null);
});
