'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { groupWidgetPlacements, visiblePlacements, widgetMatches, projectPage } = require('../src/shared/widget-layout');
const { normalizeWidgetInstances } = require('../src/main/widgets');

const conditional = { when: 'alerts', collapse: true };
const layout = (column, cols = 1) => ({ column, row: 0, cols, rows: 1 });
const card = (id,column,visibility,cols) => ({ id, type:'world-clock', layout:layout(column,cols), visibility });
const state = count => ({ badges:{ alerts:{status:'ready',count} } });

test('conditions have bounded data, default to reserved space and survive projection', () => {
  const grid = {cols:4,rows:1};
  const items = normalizeWidgetInstances([card('one',0,{when:'app',value:'  Code  '})],{grid});
  const projected = projectPage(grid,Array(4).fill(null),items,2);
  assert.deepEqual(projected.widgets[0].visibility,{when:'app',value:'Code',collapse:false});
  assert.equal(widgetMatches(projected.widgets[0].visibility,{app:'CODE'}),true);
  assert.equal(widgetMatches(projected.widgets[0].visibility,{app:'Code Insiders'}),false);
  for (const invalid of [null, {}, {when:'__proto__'}, {when:'app',value:' '}, {when:'app',value:'a'.repeat(97)},
    {when:'width',value:0}, {when:'width',value:90.5}, {when:'gaming',collapse:1}, {when:'alerts',value:1}]) {
    assert.throws(() => normalizeWidgetInstances([card('two',0,invalid)]));
  }
});

test('focus and live banners are opt-in and accept only known signal names', () => {
  const item = card('focus',0);
  assert.equal(normalizeWidgetInstances([item])[0].expandable, undefined);
  for (const banner of ['muted','live','recording']) {
    const [saved] = normalizeWidgetInstances([{ ...item, banner, expandable:true }]);
    assert.equal(saved.banner,banner);
    assert.equal(saved.expandable,true);
  }
  for (const invalid of [{expandable:1},{banner:'unknown'},{banner:'<img>'}]) {
    assert.throws(() => normalizeWidgetInstances([{ ...item,...invalid }]));
  }
});

test('badge conditions reject stale or missing readings and distinguish outages from availability', () => {
  for (const when of ['services','outage','timers','alerts']) {
    assert.equal(widgetMatches({when},{}),false);
    const key = when === 'outage' ? 'services' : when;
    const matches = (status,count) => widgetMatches({when},{badges:{[key]:{status,count}}});
    assert.equal(matches('stale',4),false);
    assert.equal(matches('ready',0),when === 'services');
    assert.equal(matches('ready',2),true);
  }
  const screen = { width:1280, height:360, activity:'gaming', viewOnly:true };
  for (const when of ['gaming','readonly','landscape']) assert.equal(widgetMatches({when},screen),true);
  assert.equal(widgetMatches({when:'portrait'},screen),false);
  assert.equal(widgetMatches({when:'width',value:1280},screen),true);
  assert.equal(widgetMatches({when:'width',value:1281},screen),false);
});

test('only equal spans can compact and unhide restores original positions without moving keys or editing the draft', () => {
  const cards = [card('last',5),card('first',0,conditional),card('wide',1,undefined,2),card('middle',4)];
  const groups = groupWidgetPlacements(cards);
  const positions = count => visiblePlacements(groups,state(count)).map(item => item?.layout.column);
  assert.deepEqual(positions(0),[4,undefined,1,0]);
  assert.deepEqual(positions(1),[5,0,1,4]);
  assert.equal(cards[0].layout.column,5);
  cards[1].visibility = {when:'alerts',collapse:false};
  assert.deepEqual(positions(0),[5,undefined,1,4]);
});

test('a stack only releases its slot when all hidden members allow it', () => {
  const alerts = { ...card('alerts',0,conditional),stackId:'group' };
  const games = { ...card('games',0,{when:'gaming',collapse:false}),stackId:'group' };
  const groups = groupWidgetPlacements([alerts,games,card('other',1)]);
  assert.equal(visiblePlacements(groups,state(0))[1].layout.column,1);
  games.visibility.collapse=true;
  assert.equal(visiblePlacements(groups,state(0))[1].layout.column,0);
  assert.deepEqual(visiblePlacements(groups,state(1))[0].members,[alerts]);
  assert.deepEqual(visiblePlacements(groups,{...state(1),activity:'gaming'})[0].members,[alerts,games]);
});
