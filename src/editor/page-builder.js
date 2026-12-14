'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  const builder = window.LastraPageBuilder;

  function createPageBuilder(dialog, api, applyDraft) {
    const byId = id => dialog.querySelector('#builder-' + id);
    const mode = byId('mode'), title = byId('name'), description = byId('description');
    const choices = byId('choices'), steps = byId('steps'), bus = byId('bus');
    const message = byId('message'), preview = byId('preview'), board = byId('board');
    const orientation = byId('orientation'), selectPage = byId('page'), apply = byId('apply');
    const prepare = byId('prepare'), record = byId('record');
    let owner, page, plan, snapshot, version = 0, sceneRead = 0, recording = false;
    const captured = [];
    const selected = new Set();

    function invalidate() {
      version++;
      plan = undefined;
      message.textContent = '';
      preview.hidden = apply.disabled = true;
    }

    function recordingState(value) {
      recording = value;
      record.textContent = t(recording ? 'Stop recording' : 'Start recording');
      record.setAttribute('aria-pressed',String(recording));
      choices.inert = mode.value === 'record' && !recording;
      byId('delay').disabled = !recording;
      prepare.disabled = recording;
    }

    function editSteps() {
      invalidate();
      steps.replaceChildren(...captured.map((item,index) => {
        const row = element('li', 'builder-step');
        const move = offset => {
          const [current] = captured.splice(index,1);
          captured.splice(index + offset,0,current);
          editSteps();
        };
        const text = element('span', '', (index + 1) + '. ' + item.label);
        const info = element('details');
        info.append(element('summary','',item.action.type),element('pre','',JSON.stringify(item.action,null,2)));
        if (item.action.type === 'delay') {
          const ms = element('input');
          Object.assign(ms,{ type:'number', value:String(item.action.ms), min:'0', max:'10000', step:'1' });
          ms.setAttribute('aria-label', t('Delay in milliseconds'));
          ms.addEventListener('input', () => { item.action.ms = ms.valueAsNumber; invalidate(); });
          text.append(ms);
        }
        row.append(text,info,
          button('↑', () => move(-1), { disabled:index === 0, label:t('Move up') }),
          button('↓', () => move(1), { disabled:index + 1 === captured.length, label:t('Move down') }),
          button('×', () => { captured.splice(index,1); editSteps(); }, { label:t('Remove') }));
        return row;
      }));
      byId('count').textContent = captured.length + ' / 20';
    }

    function appendStep(create) {
      if (!recording) return;
      if (captured.length === 20) { message.textContent = t('A sequence can contain up to 20 steps.'); return; }
      try { captured.push(create()); editSteps(); }
      catch (error) { message.textContent = t(error.message); }
    }

    async function readScenes() {
      invalidate();
      choices.replaceChildren();
      selected.clear();
      snapshot = null;
      const ticket = ++sceneRead;
      const games = mode.value === 'steam';
      message.textContent = t(games ? 'Reading Steam library…' : 'Reading OBS scenes…');
      try {
        const state = games ? await api.steamLibrary() : await api.getProductionObs();
        if (ticket !== sceneRead) return;
        const names = games ? state.map(game => game.id) : builder.sceneNames(state);
        snapshot = state;
        message.textContent = names.length ? '' : t(games ? 'No installed Steam games found.' : 'No scenes available.');
        for (const name of names) {
          const input = element('input');
          input.type = 'checkbox';
          input.checked = !games;
          if (input.checked) selected.add(name);
          input.addEventListener('change', () => {
            if (input.checked) selected.add(name);
            else selected.delete(name);
            invalidate();
          });
          const label = element('label');
          const game = games && state.find(row => row.id === name);
          label.append(input, document.createTextNode(game ? game.name + ' · ' + game.id : name));
          choices.append(label);
        }
      } catch (error) {
        if (ticket === sceneRead) message.textContent = t(error.message);
      }
    }

    let bundle;
    async function inspectPackage(contents, grants) {
      const reply = await api.inspectPackage(contents,grants);
      if (!reply?.review) throw Error(reply?.error || 'Widget provider stopped. Retry to restart it.');
      return reply.review;
    }
    byId('file').addEventListener('change',async () => {
      invalidate();
      const ticket = ++sceneRead;
      bundle = undefined;
      const options = byId('options');
      const report = byId('warnings');
      options.replaceChildren();
      report.replaceChildren();
      try {
        const file = byId('file').files[0];
        if (!file) return;
        if (file.size > 65536) throw Error('Choose a JSON manifest up to 64 KiB.');
        const contents = await file.text();
        if (ticket !== sceneRead) return;
        const discovered = await inspectPackage(contents);
        if (ticket !== sceneRead) return;
        bundle = discovered;
        title.value = bundle.manifest.name;
        const review = builder.packagePages(owner,title.value,bundle);
        report.replaceChildren(...review.requirements.map(text => element('li','',t(text))));
        for (const setting of bundle.manifest.settings) {
          const label = element('label','field',setting.label);
          const input = element('select');
          setting.choices.forEach((value,i) => input.append(new Option(String(value),String(i),false,value === setting.default)));
          input.addEventListener('change',() => {
            setting.default = setting.choices[input.selectedIndex];
            invalidate();
          });
          label.append(input);
          options.append(label);
        }
      } catch (error) {
        if (ticket !== sceneRead) return;
        bundle = undefined;
        message.textContent = t(error.message);
      }
    });

    async function packagePlan() {
      if (!bundle) throw Error('Choose a widget manifest.');
      const selectedBundle = bundle;
      const approved = await inspectPackage(JSON.stringify(selectedBundle.manifest), selectedBundle.manifest.capabilities);
      if (selectedBundle !== bundle) throw Error('Review widget permissions again.');
      return builder.packagePages(owner,title.value,{...approved,warnings:selectedBundle.warnings});
    }

    function changeMode() {
      sceneRead++;
      invalidate();
      byId('package').hidden = mode.value !== 'package';
      byId('file').value = '';
      byId('options').replaceChildren();
      byId('warnings').replaceChildren();
      bundle = undefined;
      const games = mode.value === 'steam';
      byId('steam').hidden = !games;
      const scenes = mode.value === 'obs';
      const sequence = mode.value === 'record';
      byId('describe').hidden = mode.value !== 'describe';
      byId('obs').hidden = !scenes;
      byId('sequence').hidden = !sequence;
      choices.hidden = !games && !scenes && !sequence;
      byId('review').hidden = !sequence;
      choices.replaceChildren();
      recordingState(false);
      title.value = t(games ? 'Steam games' : scenes ? 'OBS scenes' : sequence ? 'My sequence' : 'My page');
      if (games || scenes) void readScenes();
      if (sequence) {
        page.keys.forEach((key,index) => {
          if (!key) return;
          const label = key.label || key.id;
          choices.append(button(label, () => appendStep(() => builder.capture(owner,page,index))));
        });
        if (!choices.childElementCount) message.textContent = t('This page has no keys to record.');
      }
    }

    let currentScreen = 0, screens = 1;
    function renderPreview(advance = false) {
      if (!plan) return;
      const item = plan.pages[Number(selectPage.value)];
      currentScreen = advance === true ? (currentScreen + 1) % screens : 0;
      screens = window.renderLastraTemplateBoard(board,owner,item,orientation.value === 'portrait',currentScreen);
      byId('next').hidden = screens <= 1;
      const labels = item.keys.filter(Boolean).map(key => key.action?.type === 'obs-scene' ? key.action.scene : key.label);
      labels.push(...(item.widgets ?? []).map(widget => window.LastraWidgetLayout.widgetTabLabel(widget)));
      byId('summary').textContent = (screens > 1 ? (currentScreen + 1) + ' / ' + screens + ' · ' : '') + labels.join(' · ');
    }

    async function preparePlan() {
      if (recording) return;
      invalidate();
      const ticket = version;
      try {
        const result = mode.value === 'describe' ? builder.describe(owner,title.value,description.value,t)
          : mode.value === 'package' ? await packagePlan()
          : mode.value === 'steam' ? builder.steamPages(owner,title.value,await api.steamLibrary([...selected]),[...selected])
          : mode.value === 'obs' ? builder.scenePages(owner,title.value,[...selected],bus.value,snapshot)
            : builder.record(owner,page,title.value,captured);
        const check = await api.checkPageDraft(builder.candidate(owner,result));
        if (ticket !== version) return;
        if (!check.ok) throw Error(check.message);
        plan = result;
        selectPage.replaceChildren(...plan.pages.map((item,index) => {
          const option = element('option','',item.name);
          option.value = String(index);
          return option;
        }));
        byId('requirements').replaceChildren(...plan.requirements.map(text => element('li','',t(text))));
        renderPreview();
        preview.hidden = apply.disabled = false;
        preview.scrollIntoView({block:'nearest'});
      } catch (error) { if (ticket === version) message.textContent = t(error.message); }
    }

    async function applyPlan() {
      if (!plan || apply.disabled) return;
      const ticket = version;
      apply.disabled = true;
      try {
        if (mode.value === 'steam') {
          const latest = await api.steamLibrary();
          if (ticket !== version) return;
          if ([...selected].some(id => !latest.some(game => game.id === id))) throw Error('Refresh the game list.');
        }
        if (mode.value === 'obs') {
          const latest = await api.getProductionObs();
          if (ticket !== version) return;
          const available = new Set(builder.sceneNames(latest));
          if (latest.generation !== snapshot.generation || [...selected].some(name => !available.has(name))) {
            throw Error('OBS changed. Refresh the scene list and preview again.');
          }
        }
        if (!dialog.open || !applyDraft(owner,plan)) throw Error('The draft changed. Reopen the page builder.');
        dialog.close();
      } catch (error) {
        if (ticket !== version) return;
        invalidate();
        message.textContent = t(error.message);
      }
    }

    mode.addEventListener('change',changeMode);
    for (const control of [title,description,bus]) control.addEventListener('input',invalidate);
    for (const control of [selectPage,orientation]) control.addEventListener('change',renderPreview);
    byId('next').addEventListener('click',() => renderPreview(true));
    byId('rescan').addEventListener('click',readScenes);
    byId('refresh').addEventListener('click',readScenes);
    byId('invert').addEventListener('click',() => {
      for (const input of choices.querySelectorAll('input')) input.click();
    });
    record.addEventListener('click',() => { invalidate(); recordingState(!recording); });
    byId('delay').addEventListener('click',() => appendStep(() => ({ label:t('Delay in milliseconds'), action:{type:'delay',ms:250} })));
    byId('clear').addEventListener('click',() => { captured.length = 0; editSteps(); });
    prepare.addEventListener('click',preparePlan);
    apply.addEventListener('click',applyPlan);
    byId('close').addEventListener('click',() => dialog.close());
    dialog.addEventListener('close', () => {
      // A queued close event may arrive after a new draft has opened the dialog.
      if (dialog.open) return;
      invalidate();
      captured.length = 0;
      choices.replaceChildren();
      steps.replaceChildren();
      sceneRead++;
      owner = page = snapshot = null;
    });
    return (profile, current) => {
      captured.length = 0;
      selected.clear();
      snapshot = null;
      owner = profile;
      page = current;
      mode.value = 'describe';
      mode.querySelector('[value="record"]').disabled = !profile.pages.includes(page);
      description.value = '';
      bus.value = 'preview';
      editSteps();
      changeMode();
      dialog.showModal();
      description.focus();
    };
  }
  window.createLastraPageBuilder = createPageBuilder;
}
