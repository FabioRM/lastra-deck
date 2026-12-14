'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  const { compare } = window.LastraKeymapReview;
  const dialog = document.getElementById('shortcut-comparison');
  const input = dialog.querySelector('input[type=file]');
  const search = dialog.querySelector('input[type=search]');
  const filter = dialog.querySelector('select');
  const status = dialog.querySelector('[role=status]');
  const list = dialog.querySelector('ul');
  const labels = {
    changed: t('Different shortcut'), removed: t('Removal rule'), ambiguous: t('Check context'),
    unknown: t('Unknown command'), unassigned: t('Unassigned in export'), same: t('Matching shortcut'),
    absent: t('Absent from export'),
  };
  let ticket = 0, selection, rows = [];
  function reset() {
    ticket++;
    rows = [];
    search.value = input.value = '';
    filter.replaceChildren();
    list.replaceChildren();
    status.textContent = '';
    search.disabled = filter.disabled = true;
  }
  function show() {
    const words = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const matches = rows.filter(row => {
      if (filter.value && filter.value !== row.status) return false;
      const text = [row.label, row.context, row.when, row.shortcut, ...row.defaults, ...(row.scopesFound ?? [])].join(' ').toLowerCase();
      return words.every(word => text.includes(word));
    });
    status.textContent = t('Matching rows') + ' ' + matches.length + ' / ' + rows.length;
    list.replaceChildren();
    let offset = 0;
    function append() {
      for (const row of matches.slice(offset,offset+50)) {
        const li = element('li');
        li.dataset.result = row.status;
        const line = element('div','review-line');
        line.append(element('strong','',row.label), element('span','muted',labels[row.status]));
        const local = row.status === 'absent' ? '—' : row.shortcut || t('Unassigned in export');
        const reference = row.defaults.map(value => value || t('Unassigned in catalog')).join(' / ') || '—';
        const scope = [row.context,row.when].filter(Boolean).join(' · ');
        li.append(line,element('code','',t('Exported shortcut') + ' · ' + local),
          element('code','',t('Catalog default') + ' · ' + reference));
        if (scope) li.append(element('small','muted',scope));
        if (row.scopesFound?.length && (row.status === 'ambiguous' || !scope)) {
          li.append(element('small','muted',row.scopesFound.join(' / ')));
        }
        if (row.position !== undefined) li.append(button(t('View catalog entry'), () => {
          const open = selection.open;
          dialog.close();
          open(row.position);
        }, {className:'quiet'}));
        list.append(li);
      }
      offset += 50;
      if (offset < matches.length) {
        const next = element('li');
        next.append(button(t('Show more'), () => { next.remove(); append(); }, {className:'quiet'}));
        list.append(next);
      }
    }
    append();
    list.scrollTop = 0;
  }
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    reset();
    const id = ticket;
    try {
      if (!file.size || file.size > 4194304) throw Error('size');
      const data = new Uint8Array(await file.arrayBuffer());
      if (id !== ticket || !dialog.open) return;
      const encoding = data[0] === 255 && data[1] === 254 ? 'utf-16le'
        : data[0] === 254 && data[1] === 255 ? 'utf-16be' : 'utf-8';
      const text = new TextDecoder(encoding,{fatal:true}).decode(data);
      rows = compare(selection.pack,text).rows;
      filter.append(new Option(t('All results'),''));
      for (const [value,label] of Object.entries(labels)) {
        const count = rows.filter(row => row.status === value).length;
        if (count) filter.append(new Option(label+' ('+count+')',value));
      }
      search.disabled = filter.disabled = false;
      show();
    } catch {
      reset();
      status.textContent = t('Could not compare this file. Check its format and size.');
    }
  });
  search.addEventListener('input',show);
  filter.addEventListener('change',show);
  dialog.addEventListener('close', () => { reset(); selection = null; });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  window.LastraKeymapDialog = (pack,open) => {
    reset();
    selection = {pack,open};
    const help = dialog.querySelector('[data-terminal-help]');
    help.textContent = pack.id === 'codex-cli'
      ? t('For Codex CLI, select a TOML excerpt containing only tui.keymap sections, with one action per line. Leave out your other settings.')
      : pack.id === 'claude-code-terminal'
        ? t('For Claude Code terminal, you can also select your keybindings.json with context blocks. Only explicit overrides are compared.')
        : '';
    help.hidden = !help.textContent;
    dialog.querySelector('h2').textContent = t('Compare keymap') + ' · ' + pack.name;
    dialog.showModal();
  };
}
