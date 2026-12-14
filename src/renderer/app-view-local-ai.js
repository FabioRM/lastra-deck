'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  const bytes = size => size >= 2 ** 30 ? (size / 2 ** 30).toFixed(2) + ' GiB' : Math.round(size / 2 ** 20) + ' MiB';
  const labels = { loading:'Reading local models…', invalid:'Invalid runtime settings', setup:'Add a local runtime to get started.',
    unavailable:'Local AI unavailable', busy:'Updating model…' };

  function mount(container,read,dispatch) {
    const root = element('section','local-ai');
    const actions = element('header','local-ai-actions');
    const content = element('div','local-ai-content');
    const message = element('p','app-view-secondary');
    message.setAttribute('role','status');
    let visible = false, busy = false, reset;
    async function send(command) {
      if (!visible || busy) return;
      busy = root.inert = true;
      try {
        const result = await dispatch(command);
        if (result?.ok && command.action === 'unload') message.textContent = t('Model unloaded');
      } finally {
        busy = root.inert = false;
        if (visible && command.action !== 'open') feed.reload();
      }
    }
    function render(state) {
      clearTimeout(reset);
      content.replaceChildren();
      if (state.status !== 'ready') {
        message.textContent = state.message || state.error || t(labels[state.status] ?? labels.unavailable);
        return;
      }
      if (message.textContent !== t('Model unloaded')) message.textContent = '';
      for (const {label,port,rows} of state.runtimes) {
        const group = element('section','local-ai-group');
        const header = element('div','local-ai-actions');
        const status = rows ? t('Online') : t('Unavailable');
        header.append(element('h4','',label + ' · ' + status),
          button(t('Open runtime'),()=>send({action:'open',port})));
        group.append(header);
        if (rows?.length === 0) group.append(element('p','app-view-secondary',t('No models installed')));
        for (const row of rows ?? []) {
          const card = element('article','local-ai-item');
          const line = element('div','');
          const details = [t(row.loaded === null ? 'Load state unavailable' : row.loaded ? 'Loaded' : 'Installed')];
          if (row.instance && row.instance !== row.name) details.push(row.instance);
          if (Number.isFinite(row.disk)) details.push(t('Disk') + ' ' + bytes(row.disk));
          if (Number.isFinite(row.memory)) details.push(t('Memory') + ' ' + bytes(row.memory));
          else if (row.loaded) details.push(t('Memory unavailable'));
          if (Number.isFinite(row.vram)) details.push('VRAM ' + bytes(row.vram));
          line.append(element('strong','',row.name), element('p','app-view-secondary',details.join(' · ')));
          card.append(line);
          if (row.token) {
            const unload = button(t('Unload'),()=>{
              if (unload.dataset.confirm === 'true') {
                clearTimeout(reset);
                void send({action:'unload',port,token:row.token,confirm:true});
                return;
              }
              clearTimeout(reset);
              for (const other of root.querySelectorAll('[data-confirm]')) {
                delete other.dataset.confirm;
                other.textContent = t('Unload');
              }
              unload.dataset.confirm = 'true';
              unload.textContent = t('Confirm unload');
              reset = setTimeout(()=>{ delete unload.dataset.confirm; unload.textContent=t('Unload'); },5000);
            });
            card.append(unload);
          }
          group.append(card);
        }
        content.append(group);
      }
    }
    const feed = window.createVisibleFeed(read,render,{interval:30000,error:t(labels.unavailable)});
    actions.append(button(t('Edit runtimes'),()=>send({action:'configure'})),button(t('Refresh'),()=>feed.reload()));
    root.append(actions,message,content);
    container.append(root);
    function setVisible(next) {
      if (visible === next) return;
      visible = next;
      feed.setVisible(next);
      if (!next) { clearTimeout(reset); void dispatch({action:'stop'},true); }
    }
    return {setVisible,destroy:()=>setVisible(false)};
  }
  window.LastraLocalAI = { mount };
}
