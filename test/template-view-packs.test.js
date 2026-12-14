'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const {profileTemplates} = require('../src/main/profile-templates');
const {validateProfile} = require('../src/main/profile');
const {createActionRunner} = require('../src/main/actions');
const {prepareTemplatePages,compareTemplatePages} = require('../src/shared/profile-template-import');
const {planViewPack,installViewPack} = require('../src/main/template-view-packs');
const {loadCustomViews} = require('../src/main/custom-app-views');

function temporary(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'lastra-driving-'));
  t.after(() => fs.rmSync(dir,{recursive:true,force:true}));
  return path.join(dir,'views.json');
}

test('driving presets have distinct game targets and keep driver settings guarded even on a manual page',async () => {
  const {profile} = profileTemplates().find(item => item.id === 'sim-racing');
  const [,pit,driver,truck] = profile.pages;
  assert.equal(pit.keys[0].action.keys,'Alt+L');
  assert.equal(driver.apps.length,0);
  assert.ok(truck.apps.includes('eurotrucks2.exe'));
  const runner = createActionRunner({readForeground:() => 'other.exe'});
  for (const page of [pit,driver,truck]) {
    for (const key of page.keys.filter(Boolean)) {
      for (const action of [key.action,key.hold]) {
        if (action?.type !== 'hotkey') continue;
        const executable = action.targetApps[0].toLowerCase();
        assert.equal(runner.hotkeyProblem(action,{executable}),undefined);
        assert.match(runner.hotkeyProblem(action,null),/Switch to/);
        assert.equal((await runner.run(action)).ok,false);
      }
    }
  }
});

test('preview distinguishes key and widget changes and preserves the installed customized copy',() => {
  const {profile} = profileTemplates().find(item => item.id === 'sim-racing');
  const page = profile.pages[1];
  const old = structuredClone(page);
  old.templateOrigin.version = 1;
  old.keys[0].label = 'My limiter';
  old.widgets.pop();
  const draft = validateProfile({grid:profile.grid,pages:[old]});
  const [review] = compareTemplatePages(draft,page);
  assert.equal(review.update,true);
  assert.deepEqual(review.keys.changed,['limiter']);
  assert.deepEqual(review.widgets.added,['lap-time']);
  const plan = prepareTemplatePages(draft,{grid:profile.grid,pages:[page]});
  const after = validateProfile({...draft,pages:[...draft.pages,...plan.pages]});
  assert.equal(after.pages[0].keys[0].label,'My limiter');
  assert.equal(after.pages[1].templateOrigin.version,2);
  assert.deepEqual(after.pages[1].apps,[]);
  assert.throws(() => validateProfile({pages:[{...old,templateOrigin:{...old.templateOrigin,version:0}}]}));
});

test('app view installation is preview-bound, keeps customizations and rejects stale or damaged files',t => {
  const file = temporary(t);
  const review = planViewPack(file,'acc-pit').review;
  assert.equal(fs.existsSync(file),false);
  assert.throws(() => installViewPack(file,'ets-haul',review.token));
  installViewPack(file,'acc-pit',review.token);
  const config = JSON.parse(fs.readFileSync(file,'utf8'));
  config.views[0].shortcuts[0].label = 'My limiter';
  fs.writeFileSync(file,JSON.stringify(config));
  assert.throws(() => installViewPack(file,'acc-pit',review.token));
  const next = planViewPack(file,'acc-pit').review;
  assert.equal(next.previous[0].commands[0],'My limiter');
  installViewPack(file,'acc-pit',next.token);
  const views = loadCustomViews(file,[]);
  assert.equal(views.length,2);
  assert.ok(views.every(item => item.commands.every(command => command.action.type === 'hotkey')));
  assert.equal(views[0].commands[0].label,'My limiter');
  assert.equal(views[1].commands[0].label,'Pit limiter');
  assert.throws(() => planViewPack(file,'other'));
  fs.writeFileSync(file,'');
  assert.throws(() => planViewPack(file,'acc-pit'));
});
