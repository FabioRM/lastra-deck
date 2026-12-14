'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const dgram = require('node:dgram');
const net = require('node:net');
const { once } = require('node:events');
const { AlertInbox } = require('../src/main/alert-inbox');
const { WidgetSources } = require('../src/main/widget-sources');
const { settings, ConnectorsView } = require('../src/main/app-view-connectors');
const { commandSpec, sendCommand, oscPacket, oscReply } = require('../src/main/connector-commands');

const command = {id:'one',kind:'http',url:'https://example.org/items',label:'Queue',payload:'{"test":"payload"}'};
const source = {slot:1,kind:'json',url:'https://example.org/quotes',label:'Exchange',field:'data.price',format:'number'};
const market = {slot:1,symbol:'EUR/USD',kind:'fx',currency:'USD',threshold:2,price:'data.price',time:'data.time',change:'data.pct',history:'data.last'};
const config = {version:1,sources:[source],commands:[command],markets:[market]};
const local = '127.0.0.1';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-connectors-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  const file = path.join(dir,'widget-sources.json');
  const write = data => fs.writeFileSync(file,JSON.stringify(data));
  write(config);
  const state = {now:Date.now(),pct:3,fetches:0,visible:true,enabled:true,sent:[],fail:false};
  const now = () => state.now;
  const alerts = new AlertInbox(path.join(dir,'alerts.json'),{now});
  const sources = new WidgetSources(file,{now,fetcher:async () => {
    state.fetches++;
    if (state.fail) throw Error('network');
    return Response.json({data:{price:1.75,pct:state.pct,last:[1.4,1.56,1.75],time:state.now},hidden:'internal'});
  }});
  const view = new ConnectorsView(sources,{alerts,now,canRead:() => state.visible,canWrite:() => state.enabled,
    send:async item => { state.sent.push(item); return 'done'; }});
  return {state,alerts,sources,view,write};
}

test('sources, markets and widgets share one cached read, retire alerts and keep raw fields private',async t => {
  const {state,alerts,sources,view,write} = fixture(t);
  const [widget,snapshot] = await Promise.all([sources.read('json',1),view.snapshot()]);
  assert.equal(widget.value,'1.75');
  assert.equal(state.fetches,1);
  assert.equal(snapshot.quotes[0].change,3);
  assert.deepEqual(snapshot.quotes[0].points,[1.4,1.56,1.75]);
  assert.doesNotMatch(JSON.stringify([snapshot,widget]),/internal|payload/);
  assert.equal(alerts.unacknowledgedCount(),1);
  await view.snapshot();
  assert.equal(alerts.snapshot().entries[0].occurrences,1);
  state.now += 610000;
  state.fail = true;
  assert.equal((await view.snapshot()).quotes[0].status,'stale');
  assert.equal(alerts.unacknowledgedCount(),1);
  state.now += 610000;
  state.fail = false;
  state.pct = -0.5;
  write({...config,markets:[{...market,delayed:true}]});
  assert.equal((await view.snapshot()).quotes[0].status,'delayed');
  assert.equal(alerts.snapshot().entries[0].status,'recovered');
  state.now += 610000;
  state.pct = -3;
  await view.snapshot();
  assert.equal(alerts.snapshot().entries[0].occurrences,2);
  write({...config,markets:[]});
  await view.snapshot();
  assert.equal(alerts.snapshot().entries[0].status,'retired');
  state.visible = false;
  state.now += 610000;
  assert.equal((await view.snapshot()).status,'unavailable');
  assert.equal(state.fetches,4);
});

test('one-use command approval binds configuration, view, time, identity and fixed payload',async t => {
  const {state,view,write} = fixture(t);
  const {revision} = await view.snapshot();
  const send = {action:'send',id:'one',revision,url:'http://localhost:5000',payload:'other'};
  const ask = async () => ({...send,confirmation:(await view.change(send)).challenge});
  const valid = await ask();
  assert.equal(state.sent.length,0);
  assert.equal((await view.change(valid)).reply,'done');
  assert.deepEqual(state.sent,[commandSpec(command)]);
  await assert.rejects(view.change(valid));
  const expired = await ask();
  state.now += 13000;
  await assert.rejects(view.change(expired));
  const changed = await ask();
  write({...config,commands:[{...command,payload:'{}'}]});
  await assert.rejects(view.change(changed));
  write(config);
  const cancelled = await ask();
  await view.change({action:'cancel'});
  await assert.rejects(view.change(cancelled));
  state.enabled = false;
  await assert.rejects(view.change(send));
  state.visible = false;
  assert.equal((await view.change({action:'stop'})).ok,true);
  assert.equal(state.sent.length,1);
});

test('configuration constraints and HTTP cap apply before exposing command output',async () => {
  for (const url of ['http://example.org','file:///local','https://user@example.org','https://example.org/?token=demo']) {
    assert.throws(() => commandSpec({...command,url}));
  }
  assert.throws(() => settings({...config,commands:[command,command]}));
  assert.throws(() => settings({...config,markets:[{...market,slot:2}]}));
  assert.throws(() => commandSpec({...command,kind:'mqtt',topic:'bad/#',port:1234}));
  const reply = await sendCommand(command,AbortSignal.timeout(2000),async (_,opts) => {
    assert.equal(opts.redirect,'error');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.method,'POST');
    return new Response('ok\ncomplete');
  });
  assert.equal(reply,'HTTP 200 ok complete');
  await assert.rejects(sendCommand(command,AbortSignal.timeout(2000),async () => new Response('x'.repeat(17000))));
});

test('OSC loopback uses typed messages and only accepts a bounded reply',async t => {
  const socket = dgram.createSocket('udp4');
  socket.bind(0,local);
  await once(socket,'listening');
  t.after(() => socket.close());
  const spec = commandSpec({kind:'osc',label:'Cue',id:'cue',port:socket.address().port,address:'/cue',args:[5,0.5,'play']});
  socket.once('message',(bytes,peer) => {
    assert.equal(oscReply(bytes),'/cue 5 0.5 play');
    socket.send(oscPacket({address:'/ok',args:[1]}),peer.port,peer.address);
  });
  assert.equal(await sendCommand(spec,AbortSignal.timeout(2500)),'/ok 1');
  assert.throws(() => oscReply(Buffer.from('bad')));
});

test('MQTT loopback waits for the matching PUBACK, with a split CONNACK',async t => {
  const server = net.createServer(socket => {
    socket.once('data',packet => {
      assert.equal(packet[0],16);
      socket.write(Buffer.from([32,2]));
      setImmediate(() => socket.write(Buffer.from([0,0])));
      socket.once('data',publish => {
        assert.equal(publish[0],50);
        assert.equal(publish[1] & 128,128);
        assert.equal(publish.subarray(5,9).toString(),'deck');
        assert.equal(publish.readUInt16BE(9),1);
        assert.equal(publish.subarray(11).toString(),'x'.repeat(130));
        socket.write(Buffer.from([64,2,0,1]));
      });
    });
  });
  server.listen(0,local);
  await once(server,'listening');
  t.after(() => server.close());
  const spec = commandSpec({kind:'mqtt',id:'cue',label:'Cue',topic:'deck',payload:'x'.repeat(130),port:server.address().port});
  assert.equal(await sendCommand(spec,AbortSignal.timeout(2500)),'MQTT PUBACK');
});
