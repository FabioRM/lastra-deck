'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {NetworkView,traffic,counters} = require('../src/main/network-view');
const {disposeSharedPowerShell} = require('../src/main/powershell-worker');
const {fixtures,follows} = require('../src/main/sports-fixtures');

test('network rates exclude new adapters, counter resets and sampling gaps', () => {
  const first = {at:1000,rows:[{id:'a',rx:500,tx:30},{id:'b',rx:300,tx:400}]};
  const next = {at:3000,rows:[{id:'b',rx:700,tx:600},{id:'a',rx:1,tx:40},{id:'c',rx:7000,tx:6000}]};
  assert.deepEqual(traffic(first,next),{down:200,up:100,count:1});
  assert.equal(traffic(first,{...next,at:40000}),null);
  assert.equal(traffic(first,{...next,rows:[]}),null);
  assert.equal(traffic(undefined,next),null);
});

test('service traffic only reads on demand and never returns adapter IDs',async () => {
  let visible=false, reads=0, now=0;
  const view=new NetworkView({snapshot:()=>({checks:[]})},{visible:()=>visible,now:()=>now,
    read:async()=>[{id:'hidden',rx:++reads*2048,tx:reads*300}]});
  await view.snapshot();
  assert.equal(reads,0);
  visible=true;
  await view.snapshot();
  await view.snapshot();
  assert.equal(reads,1);
  now=2000;
  const result=await view.snapshot();
  assert.deepEqual(result.traffic,{down:1024,up:150,count:1});
  assert.doesNotMatch(JSON.stringify(result),/hidden/);
  visible=false;
  assert.equal((await view.snapshot()).traffic,undefined);
});

test('Windows reads interface byte counters with the existing worker',{skip:process.platform!=='win32'},async t=>{
  t.after(disposeSharedPowerShell);
  const rows=await counters();
  for (const row of rows) assert.ok(Number.isFinite(row.rx) && Number.isFinite(row.tx));
});

test('sports filters club fixtures, orders league places and strips untrusted fields',()=>{
  const following={slot:1,club:'Moon',competition:'Cup'};
  assert.deepEqual(follows([following],[{slot:1,kind:'json'}]),[following]);
  assert.throws(()=>follows([following],[{slot:1,kind:'rss'}]));
  const match={competition:'Cup',home:'Moon',away:'Sun',homeScore:1,awayScore:0,hidden:'secret'};
  const row={competition:'Cup',played:4,points:10,hidden:'secret'};
  const date=day=>'2026-01-0'+day+'T12:00:00Z';
  const data={fixtures:[
    {...match,kickoff:date(1),phase:'final'}, {...match,kickoff:date(2),phase:'final'},
    {...match,kickoff:date(3),phase:'live'}, {...match,kickoff:date(6),phase:'scheduled'},
    {...match,kickoff:date(4),phase:'scheduled'}, {...match,kickoff:date(3),phase:'live',homeScore:'bad'},
    {...match,kickoff:date(3),phase:'final',home:'Star'}],
    standings:[{...row,team:'Sun',rank:2},{...row,team:'Moon',rank:1},{...row,competition:'Other',team:'Other',rank:1}]};
  const state=fixtures(following,data,'stale',Date.parse(date(3)));
  assert.equal(state.status,'stale');
  assert.deepEqual(state.games.map(item=>item.kickoff),[3,4,2].map(day=>Date.parse(date(day))));
  assert.deepEqual(state.table.map(item=>item.team),['Moon','Sun']);
  assert.doesNotMatch(JSON.stringify(state),/secret|Star|Other/);
  assert.equal(fixtures(following,data,'unavailable',Date.parse(date(3))).games.length,0);
});
