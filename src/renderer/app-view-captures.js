'use strict';

{
  function mount(container,read,dispatch) {
    const {element,button} = window.LastraDom;
    const t = label => window.LastraI18n.t(label);
    const bar = element('div','desktop-actions');
    const status = element('p','app-view-secondary');
    status.setAttribute('role','status');
    const list = element('div','desktop-cards');
    const help = element('p','app-view-secondary',t('Clips require background recording in Windows Gaming settings.'));
    const root = element('section','desktop-tools');
    root.append(bar,help,status,list);
    container.replaceChildren(root);
    let visible, busy, version = 0;
    async function refresh() {
      const current = ++version;
      const data = await read().catch(() => null);
      if (current !== version || !visible) return;
      bar.replaceChildren(button(t('Refresh'),() => void refresh()));
      list.replaceChildren();
      if (data?.status !== 'ready') {
        status.textContent = t('Capture unavailable');
        return;
      }
      bar.append(element('strong','',data.app || t('Focus a game and refresh')));
      for (const [action,label] of [['screenshot','Screenshot'],['clip','Save recent clip']]) {
        const control = button(t(label),async () => {
          if (busy) return;
          busy = true;
          for (const item of bar.querySelectorAll('button')) item.disabled = true;
          status.textContent = t('Checking for a new file…');
          const result = await dispatch({action,target:data.target});
          busy = false;
          if (!visible) return;
          if (current !== version) return void refresh();
          status.textContent = !result ? t('Capture unavailable') :
            result.saved ? t('Saved') + ' · ' + result.saved : t('Save unconfirmed. Check Game Bar and refresh.');
          void refresh();
        });
        control.disabled = busy || !data.target;
        bar.append(control);
      }
      for (const file of data.recent) {
        const card = element('article','app-view-capability desktop-card');
        const copy = element('div');
        copy.append(element('strong','',file.name),
          element('p','app-view-secondary',new Date(file.time).toLocaleString() + ' · ' + (file.bytes/1048576).toFixed(2) + ' MiB'));
        card.append(copy,button(t('Show in folder'),() => dispatch({action:'show',id:file.id})));
        list.append(card);
      }
    }
    function setVisible(show) {
      if (show === visible) return;
      visible = show;
      version++;
      bar.replaceChildren();
      list.replaceChildren();
      status.textContent = '';
      if (show) void refresh();
    }
    return {setVisible,destroy:() => setVisible(false)};
  }
  window.LastraCaptures = {mount};
}
