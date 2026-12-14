'use strict';

{
  const {element,button} = window.LastraDom;
  const t = label => window.LastraI18n.t(label);
  function mount(container,read,dispatch) {
    const root = element('section','desktop-tools');
    const toolbar = element('div','desktop-actions');
    const content = element('div','desktop-cards');
    let tab = 'windows', timer, visible, version = 0, signature;
    const tabs = {windows:'Windows',files:'Find files'};
    for (const [name,label] of Object.entries(tabs)) {
      const item = button(t(label),() => { tab = name; show(); });
      item.dataset.desktopTab = name;
      toolbar.append(item);
    }
    root.append(toolbar,content);
    container.replaceChildren(root);

    function card(title,subtitle) {
      const row = element('article','app-view-capability desktop-card');
      const copy = element('div');
      copy.append(element('strong','',title),element('p','app-view-secondary',subtitle));
      row.append(copy);
      return row;
    }
    function command(label,action,id) {
      const item = button(label,async () => {
        item.disabled = true;
        await dispatch({action,id});
        item.disabled = false;
        if (visible && tab === 'windows') show();
      });
      item.dataset.desktopAction = action;
      return item;
    }

    async function arrange(item) {
      const epoch = ++version;
      clearTimeout(timer);
      const plan = await dispatch({action:'arrange',id:item.id});
      if (epoch !== version) return;
      if (!plan) return show();
      const title = card(item.title,item.app);
      title.append(button(t('Back'),show));
      const displays = element('div','desktop-actions');
      const positions = element('div','desktop-actions');
      const virtual = element('div','desktop-actions');
      let busy = false;
      async function move(target) {
        if (busy || epoch !== version) return;
        busy = true;
        await dispatch({action:'move',id:item.id,token:plan.token,...target});
        if (epoch === version) show();
      }
      plan.screens.forEach((name,display) => {
        const monitor = button(name,() => {
          for (const other of displays.children) other.setAttribute('aria-pressed',String(other === monitor));
          positions.replaceChildren();
          const zones = {full:t('Fill screen'),left:t('Left half'),center:t('Center half'),right:t('Right half'),
            nw:t('Top left'),ne:t('Top right'),sw:t('Bottom left'),se:t('Bottom right')};
          for (const [zone,label] of Object.entries(zones)) positions.append(button(label,() => move({display,zone})));
        });
        displays.append(monitor);
      });
      const more = button(t('Virtual desktops'),() => {
        virtual.replaceChildren(element('p','app-view-secondary',t('Requires your own trusted copy of VirtualDesktop11.exe. Choose an existing desktop.')));
        for (let desktop=1;desktop<=12;desktop++) virtual.append(button(String(desktop),() => move({desktop})));
      });
      content.replaceChildren(title,displays,positions,more,virtual);
    }

    async function list(epoch) {
      let state;
      try { state = await read(); } catch { state = null; }
      if (epoch !== version) return;
      const next = JSON.stringify(state);
      if (next !== signature) {
        signature = next;
        content.replaceChildren();
        if (state?.status !== 'available') {
          content.append(element('p','app-view-secondary',t('Window control unavailable')));
        } else {
          const dock = element('div','desktop-actions');
          dock.append(element('strong','',t('Favourites')));
          if (!state.pins.length) dock.append(element('span','app-view-secondary',t('Star a window to keep its app here.')));
          for (const pin of state.pins) {
            const group = element('div','desktop-pin');
            const launch = command((pin.running ? '● ' : '○ ') + pin.app,'activate',pin.id);
            launch.setAttribute('aria-label',pin.app + ' · ' + t(pin.running ? 'Running' : 'Launch'));
            const remove = command('★','unpin',pin.id);
            remove.setAttribute('aria-label',t('Unpin') + ' ' + pin.app);
            group.append(launch,remove);
            dock.append(group);
          }
          content.append(dock);
          for (const item of state.windows) {
            const row = card(item.title,item.app);
            row.append(command(t('Focus'),'focus',item.id));
            if (item.allowed) row.append(button(t('Arrange'),() => arrange(item)));
            if (item.allowed && !item.pinned) row.append(command(t('Star'),'star',item.id));
            if (item.allowed) row.append(command(t('Close window'),'close',item.id));
            content.append(row);
          }
        }
      }
      timer = setTimeout(() => list(epoch),3000);
    }

    function files() {
      let searching = false;
      const bar = element('div','desktop-actions');
      const keyboard = element('div','desktop-keyboard');
      keyboard.hidden = true;
      const chips = element('div','desktop-actions');
      const hits = element('div','desktop-cards');
      const inputs = {};
      let active;
      function update() {
        chips.replaceChildren();
        hits.replaceChildren();
        for (const [field,input] of Object.entries(inputs)) {
          if (!input.value.trim()) continue;
          const text = input.selectedOptions?.[0]?.textContent || input.value.trim();
          chips.append(button(input.getAttribute('aria-label') + ' · ' + text + ' ×',() => {
            inputs[field].value = '';
            update();
          }));
        }
        go.disabled = searching || !chips.childElementCount;
      }
      for (const [field,label,choices] of [
        ['name','File name'],['extension','Extension'],
        ['date','Modified',{day:'24 h',week:'7 days',month:'30 days'}],
        ['size','Size',{small:'< 1 MiB',medium:'1–100 MiB',large:'≥ 100 MiB'}],
      ]) {
        const input = element(choices ? 'select' : 'input');
        input.setAttribute('aria-label',t(label));
        input.name = field;
        inputs[field] = input;
        if (choices) {
          input.append(new Option(t(label),''));
          for (const [value,name] of Object.entries(choices)) input.append(new Option(t(name),value));
          input.onfocus = () => { keyboard.hidden = true; };
        } else {
          input.placeholder = t(label);
          input.maxLength = field === 'name' ? 100 : 15;
          input.onfocus = input.onclick = () => { active = input; keyboard.hidden = false; };
          input.onkeydown = event => { if (event.key === 'Enter') go.click(); };
        }
        input.oninput = update;
        bar.append(input);
      }
      window.mountLastraTouchKeyboard(keyboard,{extended:true,extraLetters:'àèéìòù',
        getValue:() => active?.value ?? '',setValue:value => {
          if (active) { active.value = value.slice(0,active.maxLength); update(); }
        },done:() => { keyboard.hidden = true; }});
      const filters = () => Object.fromEntries(Object.entries(inputs).map(([field,input]) => [field,input.value.trim()]));
      const go = button(t('Search'),async () => {
        const selected = filters();
        keyboard.hidden = true;
        searching = true;
        go.disabled = true;
        hits.replaceChildren(element('p','app-view-secondary',t('Searching…')));
        const response = await dispatch({action:'search',filters:selected});
        searching = false;
        go.disabled = !chips.childElementCount;
        if (!hits.isConnected || JSON.stringify(filters()) !== JSON.stringify(selected)) return;
        hits.replaceChildren();
        if (!response) return;
        if (!response.results.length) hits.append(element('p','app-view-secondary',t('No indexed files found.')));
        for (const hit of response.results) {
          const row = card(hit.file,hit.date + ' · ' + (hit.bytes/1048576).toFixed(2) + ' MiB');
          if (hit.open) row.append(command(t('Open'),'open',hit.id));
          row.append(command(t('Show in folder'),'show',hit.id));
          hits.append(row);
        }
      });
      bar.append(go);
      content.replaceChildren(bar,chips,keyboard,hits);
      update();
    }

    function show() {
      version++;
      clearTimeout(timer);
      for (const item of toolbar.children) item.setAttribute('aria-pressed',String(item.dataset.desktopTab === tab));
      signature = undefined;
      content.replaceChildren();
      if (!visible) return;
      if (tab === 'windows') void list(version);
      else files();
    }
    function setVisible(value) {
      if (visible === value) return;
      visible = value;
      show();
    }
    return {setVisible,destroy:() => setVisible(false)};
  }
  window.LastraDesktop = {mount};
}
