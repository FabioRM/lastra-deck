'use strict';

{
  const {element,button} = window.LastraDom;
  const t = label => window.LastraI18n.t(label);
  function mount(container,read,dispatch) {
    const root = element('section','desktop-tools');
    container.replaceChildren(root);
    let timer,epoch = 0,visible = false,signature,busy = false,filter = 'all';
    function control(label,action,target = {}) {
      return button(label,async () => {
        if (busy || !visible) return;
        busy = true;
        clearTimeout(timer);
        ++epoch;
        try { await dispatch({action,...target}); }
        finally {
          busy = false;
          if (visible) void refresh(++epoch);
        }
      });
    }
    function render(state) {
      root.replaceChildren();
      const bar = element('div','desktop-actions');
      root.append(bar);
      if (state.status === 'setup') {
        root.append(element('p','app-view-secondary',t('Load Lastra Tabs in Chrome or Edge. Open the extension in the profile to share and choose HTTPS sites.')));
        bar.append(control(t('Pair browser'),'pair'));
        return;
      }
      bar.append(control(t('Disconnect'),'disconnect'));
      if (state.status === 'pairing') {
        root.append(element('strong','',state.code),element('p','app-view-secondary',t('Enter this code in Lastra Tabs within two minutes. Keep this view open.')));
        return;
      }
      if (state.status !== 'ready') return;
      for (const [mode,label] of Object.entries({all:t('All tabs'),pinned:t('Pinned'),audible:t('Playing audio')})) {
        const option = button(label,() => { filter = mode; render(state); });
        option.setAttribute('aria-pressed',String(filter === mode));
        bar.append(option);
      }
      const tabs = state.tabs.filter(tab => filter === 'all' || tab[filter]);
      if (!tabs.length) root.append(element('p','app-view-secondary',t('No matching shared tabs.')));
      for (const tab of tabs) {
        const row = element('article','app-view-capability desktop-card');
        const text = element('div');
        const info = [tab.origin,tab.active && t('Active'),tab.pinned && t('Pinned'),tab.audible && t('Playing audio')];
        text.append(element('strong','',tab.title || tab.origin),element('p','app-view-secondary',info.filter(Boolean).join(' · ')));
        const target = {id:tab.id,revision:state.revision};
        row.append(text,control(t('Switch tab'),'switch',target),control(tab.muted ? t('Unmute tab') : t('Mute tab'),'mute',target),
          control(t('Open home page'),'open',target));
        root.append(row);
      }
    }
    async function refresh(version) {
      let state;
      try { state = await read(); } catch { state = null; }
      if (!visible || version !== epoch) return;
      const next = JSON.stringify(state);
      if (next !== signature) {
        render(state || {status:'setup'});
        signature = next;
      }
      timer = setTimeout(() => refresh(version),state?.status === 'ready' ? 2000 : 1000);
    }
    function setVisible(value) {
      if (visible === value) return;
      visible = value;
      ++epoch;
      clearTimeout(timer);
      signature = undefined;
      root.replaceChildren();
      if (visible) void refresh(epoch);
    }
    return {setVisible,destroy:() => setVisible(false)};
  }
  window.LastraBrowserTabs = {mount};
}
