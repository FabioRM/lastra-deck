'use strict';

{
  const dom = window.LastraDom;
  const { element } = dom;

  function mount(container, read, dispatch) {
    const root = element('section', 'web-embeds');
    const notice = element('p', 'app-view-secondary');
    notice.setAttribute('role', 'status');
    const displays = element('p', 'app-view-secondary');
    const entries = element('div', 'web-embeds-list');
    let signature;
    let submitting = false;

    // Dispatches one command at a time and disables the control while it runs.
    function button(label, command) {
      const control = dom.button(label, async () => {
        if (submitting) return;
        submitting = true;
        control.disabled = true;
        try { await dispatch(command); } finally {
          submitting = false;
          control.disabled = false;
          feed.reload();
        }
      });
      return control;
    }

    function card(entry, running, last) {
      const article = element('article', 'app-view-capability');
      const actions = element('div', 'web-embed-actions');
      const open = button(running === entry.id ? 'Opening…' : 'Open workspace', { action: 'apply', id: entry.id });
      open.disabled = Boolean(running);
      actions.append(open);
      const scope = entry.apps ? `${entry.apps} ${entry.apps === 1 ? 'app' : 'apps'}` : 'PowerToys Workspaces';
      article.append(element('h4', '', entry.name), element('p', 'app-view-secondary', `${entry.id} · ${scope}`), actions);
      for (const result of last?.id === entry.id ? last.results : []) {
        article.append(element('p', 'app-view-secondary', `${result.name} · ${result.status}`));
      }
      return article;
    }

    function render(state) {
      const next = JSON.stringify(state);
      if (signature === next) return;
      signature = next;
      const workspaces = state.entries ?? [];
      notice.textContent = state.error ?? (state.status === 'loading' ? 'Reading workspaces…'
        : workspaces.length ? '' : window.LastraI18n.t('Save the current layout to create your first workspace.'));
      displays.textContent = (state.displays ?? []).map((display) =>
        `${display.label || 'Display'} · ${display.id}${display.primary ? ' · Primary' : ''}`).join(' / ');
      entries.replaceChildren(...workspaces.map((entry) => card(entry, state.running, state.last)));
    }

    const toolbar = element('header');
    const form = element('form', 'workspace-capture');
    form.hidden = true;
    const name = element('input');
    name.maxLength = 80;
    name.required = true;
    name.setAttribute('aria-label', window.LastraI18n.t('Workspace name'));
    name.placeholder = name.getAttribute('aria-label');
    const keyboard = element('div');
    window.mountLastraTouchKeyboard(keyboard, {getValue:()=>name.value, setValue:value=>{name.value=value.slice(0,80);}, done:()=>{keyboard.hidden=true;}});
    name.onfocus = () => { keyboard.hidden=false; };
    const options = element('div');
    const assign = element('input');
    assign.type = 'checkbox';
    const label = element('label');
    label.append(assign, window.LastraI18n.t('Add a key to this activity'));
    const save = element('button','',window.LastraI18n.t('Save'));
    save.type = 'submit';
    let activity;
    form.onsubmit = async event => {
      event.preventDefault();
      if (submitting) return;
      submitting = true;
      save.disabled = true;
      try {
        const windows = [...options.querySelectorAll('input:checked')].map(input=>input.value);
        const result = await dispatch({action:'capture', name:name.value.trim(), windows, assignKey:assign.checked, activity});
        if (result) { form.hidden=true; await feed.reload(); notice.textContent=window.LastraI18n.t(result.message); }
      } finally { submitting=false; save.disabled=false; }
    };
    const cancel = dom.button(window.LastraI18n.t('Cancel'), () => { form.hidden=true; });
    cancel.type = 'button';
    form.append(name,keyboard,options,label,save,cancel);
    toolbar.append(dom.button(window.LastraI18n.t('Save current layout'), async () => {
      const result = await dispatch({ action:'list-windows' });
      if (!result) return;
      keyboard.hidden=true;
      assign.checked=false;
      name.value='';
      activity=result.activity;
      save.disabled = !result.windows.length;
      options.replaceChildren(...result.windows.map(item=>{
        const row=element('label'), check=element('input');
        check.type='checkbox'; check.value=item.id;
        row.append(check, `${item.app} · ${item.title}`);
        return row;
      }));
      form.hidden=false;
      if (!result.windows.length) notice.textContent=window.LastraI18n.t('Open a window to save its position.');
    }));
    toolbar.append(button('Edit workspaces', { action: 'configure' }));
    root.append(toolbar, form, notice, displays, entries);
    container.replaceChildren(root);
    const feed = window.createVisibleFeed(read, render, { error: 'Could not read workspaces.' });
    return feed;
  }

  window.LastraWorkspaces = { mount };
}
