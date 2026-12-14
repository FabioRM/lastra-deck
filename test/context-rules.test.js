'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {setTimeout: wait} = require('node:timers/promises');
const {parseRules, matchesEvent, matchesWindow, eligibleKey, EventTriggers} = require('../src/main/context-rules');
const {StreamActivity} = require('../src/main/stream-activity');

const game = {kind:'game',app:'Game.exe',audioPreset:'gaming'};
const call = {kind:'call',app:'Meeting.exe',title:'In a call'};
const calendar = {kind:'calendar',title:'Design',minutesBefore:3};
const rules = parseRules({version:1,contexts:[game,call,calendar]}).contexts;
const trigger = {event:'login',activity:'main',key:'bar:alarm'};

test('context rules reject invalid matchers and non-registered event actions', () => {
  for (const row of [{...game,app:'*'}, {...game,app:'../game.exe'}, {...call,title:''}, {...calendar,minutesBefore:61},
    {...calendar,activity:'unknown'}, {...game,audioPreset:'auto'}, {kind:'stream',title:'no'}]) {
    assert.throws(() => parseRules({version:1,contexts:[row]}));
  }
  for (const triggers of [[trigger,trigger],[{...trigger,key:'alarm'}],[{...trigger,event:'scene'}],[{...trigger,run:'app.exe'}]]) {
    assert.throws(() => parseRules({version:1,triggers}));
  }
  for (const type of ['text','launch','macro','hotkey','timer','obs-scene']) assert.equal(eligibleKey({action:{type}}),false);
  assert.equal(eligibleKey({action:{type:'sound'},confirm:'hold'}),false);
  assert.equal(eligibleKey({action:{type:'media'}}),true);
  assert.equal(matchesWindow(call,{executable:'meeting.exe',title:'Inbox'}),false);
  assert.equal(matchesWindow(call,{executable:'meeting.exe',title:'Lastra · IN A CALL'}),true);
});

test('calendar matches a selected timed occurrence from its lead time until the end', () => {
  const event = {title:'Design',startAt:500000,endAt:600000};
  for (const [at,result] of [[319999,false],[320000,true],[500000,true],[600000,false]]) {
    assert.equal(matchesEvent(calendar,event,at),result);
  }
  assert.equal(matchesEvent(calendar,{...event,allDay:true},450000),false);
  assert.equal(matchesEvent(calendar,{...event,title:'Design B'},450000),false);
});

test('nested activity transitions restore in order, ignore duplicates, respect manual activity and page locks', async () => {
  let activity = 'work', locked = false;
  const selections = [], applied = [];
  const engine = new StreamActivity({rules,current:()=>activity,enabled:()=>true,locked:()=>locked,
    select:id=>{activity=id;selections.push(id);},apply:id=>applied.push(id),delay:5});
  const update = active => engine.observe({status:'connected',streaming:{active}});
  engine.update(rules[0],true);
  engine.update(rules[0],true);
  await Promise.resolve();
  assert.deepEqual(applied,['gaming']);
  update(true);
  assert.equal(engine.reason,'OBS live');
  update(false);
  update(true);
  await wait(15);
  assert.equal(activity,'streaming');
  update(false);
  await wait(15);
  engine.update(rules[0],false);
  await wait(15);
  assert.deepEqual(selections,['gaming','streaming','gaming','work']);
  engine.update(rules[1],true);
  engine.manual();
  activity='main';
  engine.update(rules[1],true);
  engine.update(rules[1],false);
  await wait(15);
  assert.equal(activity,'main');
  locked=true;
  engine.update(rules[2],true);
  locked=false;
  engine.update(rules[2],true);
  assert.equal(activity,'main');
  engine.stop();
});

test('polling is bounded and ignores an in-flight calendar read after the panel disconnects', async () => {
  let reads=0, finish;
  const engine=new StreamActivity({rules,current:()=>'work',locked:()=>false,select:()=>assert.fail()});
  const sources={list:()=>{reads++;return [];},now:()=>400000,agenda:()=>new Promise(resolve=>{finish=resolve;})};
  const first=engine.poll(sources);
  await engine.poll(sources);
  engine.stop();
  finish({event:{title:'Design',startAt:500000,endAt:600000}});
  await first;
  assert.equal(reads,1);
  assert.equal(engine.owner,null);
  assert.equal(engine.active.size,0);
});

test('login fires once, scene changes do not fire on connect, and timer triggers require the selected activity', async () => {
  const ran=[];
  let activity='main',blocked=false;
  const rules=parseRules({version:1,triggers:[trigger,{...trigger,event:'timer',match:'tea'},{...trigger,event:'scene',match:'Live'}]}).triggers;
  const events=new EventTriggers({rules,current:()=>activity,blocked:()=>blocked,run:row=>ran.push(row.event),log:()=>assert.fail()});
  const scene=program=>events.observe({status:'connected',program});
  await events.fire('login');
  await events.fire('login');
  await scene('Live');
  await scene('Intro');
  await scene('Live');
  await scene('Live');
  await events.observe({status:'disconnected'});
  await scene('Live');
  activity='gaming';
  await events.fire('timer','tea');
  activity='main';
  blocked=true;
  await events.fire('timer','tea');
  blocked=false;
  await events.fire('timer','tea');
  assert.deepEqual(ran,['login','scene','timer']);
});
