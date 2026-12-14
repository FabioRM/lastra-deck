'use strict';

window.mountShortcutSearch = function ({api, current, capacity, makeKey, firstSheet, restoreFeedback}) {
  const {t} = window.LastraI18n;
  const {shortcutRows, filterShortcutRows} = window.LastraShortcutLibrary;
  const open = document.getElementById('shortcut-search-open');
  const dialog = document.getElementById('shortcut-search-dialog');
  const input = dialog.querySelector('input');
  const results = dialog.querySelector('[data-results]');
  const status = dialog.querySelector('[role=status]');
  let owner, rows = [], visible = [], limit;

  function clearResults() {
    for (const key of results.querySelectorAll('.key')) key.dispatchEvent(new Event('lastra:gesture-cancel'));
    results.replaceChildren();
  }
  function close() {
    owner = undefined;
    clearResults();
    if (dialog.open) dialog.close();
  }
  function valid(view) {
    return owner === view && current()?.revision === view.revision && dialog.open;
  }
  async function pin(view, slot, button) {
    if (!valid(view)) return;
    button.disabled = true;
    try {
      const result = await api.pinShortcut(view.revision, slot.id, !slot.pinned, capacity());
      if (!result.ok) throw new Error(t(result.message));
      close();
      firstSheet();
    } catch (error) {
      if (valid(view)) { status.textContent = t(error.message); button.disabled = false; }
    }
  }
  async function diagnose(view, key, button, details) {
    if (!valid(view)) return;
    if (!details.hidden) { details.hidden = true; button.setAttribute('aria-expanded','false'); return; }
    button.disabled = true;
    try {
      const info = await api.diagnoseShortcut(view.revision,key.id);
      if (!valid(view) || !button.isConnected) return;
      if (!info.target) throw Error(info.message || 'Invalid shortcut.');
      const lines = [
        [info.target, info.mode, info.layout, info.language].filter(Boolean).join(' · '),
        [t(info.expected), info.scope, info.keys].filter(Boolean).join(' · '),
        [info.local ? t('Local override') : t('Catalog default'), info.catalog, t('App keymap unverified')].filter(Boolean).join(' · '),
        info.reason && t(info.reason),
        info.global && t('Global Lastra shortcut'),
        info.observed && t('Global shortcut observed in CSV'),
        info.altGr && t('May overlap with AltGr'),
        info.conflicts.length && t('Possible conflicts') + ' · ' + info.conflicts.map(label => t(label)).join(', '),
        info.imported && 'CSV · ' + new Date(info.imported).toLocaleString() + ' · ' + info.os,
      ];
      details.textContent = lines.filter(Boolean).join('\n');
      details.hidden = false;
      button.setAttribute('aria-expanded','true');
      details.scrollIntoView({block:'nearest'});
    } catch (error) { if (valid(view)) status.textContent = t(error.message); }
    finally { button.disabled = false; }
  }
  function draw() {
    clearResults();
    const view = owner;
    if (!view) return;
    for (const {key} of visible.slice(0,limit)) {
      const row = document.createElement('div');
      row.className = 'shortcut-search-row';
      row.append(makeKey({...key,label:t(key.label)}, view));
      if (!key.id.startsWith('edit:')) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = t(key.pinned ? 'Unpin' : 'Pin');
        button.setAttribute('aria-label', button.textContent + ' · ' + t(key.label));
        button.addEventListener('click', () => pin(view,key,button));
        row.append(button);
      }
      const inspect = document.createElement('button');
      inspect.type = 'button';
      inspect.textContent = t('Details');
      inspect.setAttribute('aria-label', inspect.textContent + ' · ' + t(key.label));
      inspect.setAttribute('aria-expanded','false');
      const details = document.createElement('div');
      details.className = 'shortcut-observation';
      details.hidden = true;
      inspect.onclick = () => diagnose(view,key,inspect,details);
      row.append(inspect);
      results.append(row,details);
    }
    if (visible.length > limit) {
      const more = document.createElement('button');
      more.textContent = t('Show more');
      more.onclick = () => { limit += 24; draw(); };
      results.append(more);
    }
    status.textContent = visible.length ? '' : t('No matching shortcuts.');
  }
  function filter() {
    visible = filterShortcutRows(rows,{query:input.value});
    limit = 24;
    draw();
  }
  window.mountLastraTouchKeyboard(dialog.querySelector('[data-keyboard]'), {
    getValue:()=>input.value, setValue:value=>{ input.value=value; filter(); },
    done:()=>results.querySelector('button')?.focus(), extended:true,
  });
  input.addEventListener('input',filter);
  dialog.querySelector('[data-close]').onclick = close;
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    owner=undefined;
    clearResults();
    restoreFeedback();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
  open.onclick = async () => {
    const view = current();
    if (!view || open.hidden) return;
    owner = view;
    rows = [];
    input.value = '';
    input.placeholder = t('Search shortcuts');
    input.setAttribute('aria-label',input.placeholder);
    dialog.querySelector('h2').textContent = t('Search shortcuts') + ' · ' + view.pageName;
    dialog.querySelector('[data-close]').textContent = t('Close');
    dialog.showModal();
    input.focus();
    // The configured keys are already present, including local bindings.
    const keys = [...view.slots, ...view.editingKeys].filter(Boolean);
    const pack = {id:view.page, name:view.pageName, keys};
    rows = shortcutRows([pack],t);
    filter();
    try {
      const extra = await api.searchShortcuts(view.revision);
      if (!valid(view)) return;
      if (!extra.slots) throw new Error(t(extra.message));
      if (extra.slots.length) {
        rows.push(...shortcutRows([{...pack,keys:extra.slots}],t));
        filter();
      }
    } catch (error) { if (valid(view)) status.textContent = t(error.message); }
  };
  return function update(view, onKeys) {
    open.hidden = !api?.searchShortcuts || !onKeys || !view?.shortcutPack || view.targetUnavailable || view.sessionBlocked || view.viewOnly;
    open.title = t('Search shortcuts');
    open.setAttribute('aria-label',open.title);
    if (owner && (open.hidden || owner.revision !== view?.revision)) close();
  };
};
