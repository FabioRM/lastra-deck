'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PrometheusView, normalizePrometheus } = require('../src/main/app-view-prometheus');
const { grafanaResult, netdataResult, lokiResult } = require('../src/main/monitoring-providers');
const { tempDir } = require('./helpers/temp-dir');

const now = 1800000000000;
const metric = { id: 'net', host: 'NAS', service: 'Storage', name: 'Available', query: 'space_available' };
const base = { name: 'Lab', url: 'https://monitor.example.org/lab', dashboard: 'https://dash.example.org/d/lab?orgId=1' };
const grafana = { ...base, id: 'g', provider: 'grafana', datasource: 'prom-1', metrics: [{ ...metric, display: 'free-space' }] };
const netdata = { ...base, id: 'n', provider: 'netdata', metrics: [{ ...metric, query: 'disk_space._', dimension: 'avail' }] };
const loki = { ...base, id: 'l', provider: 'loki', metrics: [{ ...metric, query: '{app="smb"}' }] };
const frames = [{ schema: { fields: [{ type: 'time' }, { type: 'number' }] }, data: { values: [[now],[0]] } }];
const series = frames => ({ results: { A: { frames } } });
const lines = values => ({ status: 'success', data: { resultType: 'streams', result: [{ stream: { app: 'private label' }, values }] } });
const line = (age, msg) => [String(now - age) + '000000', msg];

function fixture(t, sources) {
  const file = path.join(tempDir(t,'lastra-monitoring-'), 'sources.json');
  const save = () => fs.writeFileSync(file, JSON.stringify({ version: 1, sources }));
  save();
  const calls = [], opened = [];
  const view = new PrometheusView(file, { now: () => now, openExternal: async url => opened.push(url), fetcher: async (target, options) => {
    const url = new URL(target);
    calls.push({url,options});
    if (url.pathname.endsWith('ds/query')) return Response.json(series(frames));
    if (url.pathname.endsWith('v1/data')) return Response.json({labels:['time','avail'],data:[[now,42]]});
    return Response.json(lines([line(1000, 'Error: private message')]));
  } });
  return { view, calls, opened, save };
}

test('Grafana, Netdata and Loki use separate endpoints, share reads and project only selected fields', async t => {
  const { view, calls } = fixture(t,[grafana,netdata,loki]);
  const [snapshot,again] = await Promise.all([view.snapshot(),view.snapshot()]);
  assert.equal(again,snapshot);
  assert.equal(calls.length,3);
  assert.deepEqual(calls.map(c => c.url.pathname), ['/lab/api/ds/query','/lab/api/v1/data','/lab/loki/api/v1/query_range']);
  assert.ok(calls.every(c => c.options.redirect === 'error'));
  const [a,b,c] = calls;
  assert.equal(JSON.parse(a.options.body).queries[0].datasource.uid, 'prom-1');
  assert.equal(JSON.parse(a.options.body).queries[0].instant, true);
  assert.equal(b.url.searchParams.get('dimensions'),'avail');
  assert.equal(b.url.searchParams.get('chart'),'disk_space._');
  assert.equal(c.url.searchParams.get('limit'),'5');
  assert.match(c.url.searchParams.get('query'), /critical/);
  const [g,n,l] = snapshot.sources.map(source => source.metrics[0]);
  assert.equal(g.display,'free-space');
  assert.equal(g.value,0);
  assert.equal(n.value,42);
  assert.deepEqual(l.events,[{at:now-1000,text:''}]);
  assert.doesNotMatch(JSON.stringify(snapshot), /private|monitor\.example|space_available|disk_space|smb|prom-1/);
});

test('rejects ambiguous metrics and invalid configurations without turning empty data into a zero', () => {
  assert.equal(grafanaResult(series([...frames,...frames])).status,'multiple-series');
  assert.equal(grafanaResult(series([])).status,'empty');
  assert.equal(grafanaResult({results:{A:{error:'bad',frames}}}).status,'invalid-result');
  assert.equal(netdataResult({labels:['time','a','b'],data:[[0,1,2]]}).status,'multiple-series');
  assert.equal(netdataResult({labels:['time','a'],data:[[0,null]]}).status,'invalid-result');
  for (const source of [{ ...grafana, datasource: undefined },{ ...netdata, metrics:[metric] },
    { ...loki, dashboard:null },{ ...loki, metrics:[metric] },{ ...loki, includeText:'yes' },{ ...base, provider:'other' }]) {
    assert.throws(() => normalizePrometheus({version:1,sources:[source]}));
  }
});

test('opt-in log text is bounded, filtered and sorted and never reused for stale events', () => {
  const values = [line(900001,'old'),line(-100,'future'),line(30,'Error secret=123'),line(20,'Error\nserver'),
    ...[70,80,40,90,100].map(age => line(age,'E'.repeat(500)))];
  const result = lokiResult(lines(values), true, now);
  assert.equal(result.events.length,5);
  assert.deepEqual(result.events[0],{at:now-20,text:'Error server'});
  assert.equal(result.events[1].text,'');
  assert.equal(result.events[2].text.length,180);
});

test('only an observed event opens the configured detail dashboard at the matching time', async t => {
  const sources = [{ ...loki }];
  const { view, opened, save } = fixture(t,sources);
  const [source] = (await view.snapshot()).sources;
  const command = { action:'open-event', id:'l', metricId:'net', revision:source.dashboardRevision, at:now-1000 };
  await assert.rejects(view.change({...command,at:now}));
  await view.change(command);
  assert.equal(opened[0], base.dashboard + '&from=' + (now-31000) + '&to=' + (now+29000));
  sources[0].includeText = true;
  save();
  await assert.rejects(view.change(command));
  assert.equal(opened.length,1);
});
