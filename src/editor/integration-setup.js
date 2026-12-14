'use strict';

(() => {
  const { element, button } = window.LastraDom;
  const api = window.lastraEditor;
  const dialog = document.getElementById('integration-setup');
  const triggers = ['integration-setup-open', 'settings-integrations'].map((id) => document.getElementById(id));
  const refresh = dialog.querySelector('[data-setup-refresh]');
  const close = dialog.querySelector('[data-setup-close]');
  const status = dialog.querySelector('[data-setup-status]');
  const choices = dialog.querySelector('[data-setup-choices]');
  const detail = dialog.querySelector('[data-setup-detail]');
  const labels = {
    ready: 'Available', setup: 'Needs setup', configured: 'Configured', limited: 'Limited', offline: 'Offline',
    unavailable: 'Unavailable', unknown: 'Not observed', granted: 'Granted', required: 'Required', observed: 'Observed',
  };
  let result;
  let selection;
  let revision = 0;
  let opening = false;

  const stateLabel = (state) => Object.hasOwn(labels, state) ? t(labels[state]) : t(labels.unknown);

  function list(heading, rows) {
    if (!rows?.length) return [];
    const values = element('dl');
    for (const { name, state } of rows) values.append(element('dt', '', t(name)), element('dd', '', stateLabel(state)));
    return [element('h4', '', t(heading)), values];
  }

  async function openAction(provider, action) {
    if (opening) return;
    opening = true;
    const request = revision;
    status.textContent = window.LastraI18n.t('Opening setup…');
    try {
      const answer = await api.openIntegrationSetup({ provider, action });
      if (dialog.open && revision === request) status.textContent = answer?.ok ? window.LastraI18n.t('Setup opened.') : t('The selected setup could not be opened.');
    } catch {
      if (dialog.open && revision === request) status.textContent = t('The selected setup could not be opened.');
    } finally { opening = false; }
  }

  const t = label=>window.LastraI18n.t(label);
  const responses = {
    passed:'Check passed.',failed:'Check failed or provider unavailable. Review setup and retry.',
    authorizing:'Finish authorization in the browser, then test the connection.',
    invalid:'Check the values and the existing settings file.',blocked:'Unlock Windows and enable controls first.',
    busy:'A check is in progress. Try again shortly.',saved:'Settings saved.',duplicate:'This link is already saved.',
    existing:'A client ID already exists. Open the existing settings to change it.',
  };
  const testLabels = {chatgpt:'Validate saved links',services:'Test first configured service',audio:'Read current devices',
    vscode:'Check VS Code sessions',claude:'Check Claude Code sessions',obs:'Refresh OBS connection',spotify:'Test Spotify connection'};

  function editorControls(selected) {
    const provider = selected.id;
    const group = element('div','integration-checks');
    function input(label,maxLength) {
      const field = element('label','field',t(label));
      const control = element('input');
      control.maxLength = maxLength;
      control.autocomplete = 'off';
      control.spellcheck = false;
      field.append(control);
      group.append(field);
      return control;
    }
    async function perform(action,values={}) {
      if (opening || provider!==selection) return;
      const request = ++revision;
      opening = refresh.disabled = group.inert = choices.inert = true;
      status.textContent = t('Checking…');
      try {
        const response = await api.checkIntegration({provider,action,...values});
        if (!dialog.open || request!==revision) return;
        if (['passed','failed','saved','authorizing'].includes(response)) {
          result = await api.readIntegrationSetup();
          if (!dialog.open || request!==revision) return;
          if (response==='saved') render();
          else render(group);
        }
        status.textContent = t(responses[response] ?? responses.failed);
      } catch {
        if (request===revision) status.textContent = t(responses.failed);
      } finally {
        opening = refresh.disabled = group.inert = choices.inert = false;
      }
    }
    if (provider==='spotify') {
      const id = input('Spotify client ID (public)',32);
      group.append(button(t('Save new client ID'),()=>perform('configure',{clientId:id.value.trim()})),
        button(t('Connect Spotify'),()=>perform('connect')));
    }
    if (provider==='chatgpt') {
      const name = input('Name',80);
      const url = input('ChatGPT conversation or Project URL',2048);
      group.append(button(t('Save link'),()=>perform('add',{name:name.value,url:url.value.trim()})));
    }
    if (Object.hasOwn(testLabels,provider)) group.append(button(t(testLabels[provider]),()=>perform('test')));
    return group;
  }

  function render(keep) {
    choices.replaceChildren();
    detail.replaceChildren();
    if (!result?.providers?.length) return;
    const selected = result.providers.find(({ id }) => id === selection) ?? result.providers[0];
    selection = selected.id;
    for (const { id, name, state } of result.providers) {
      const item = button(t(name), () => {
        selection = id;
        status.textContent = '';
        render();
        choices.querySelector('[aria-pressed="true"]')?.focus();
      });
      item.setAttribute('aria-pressed', String(id === selection));
      item.append(element('small', '', stateLabel(state)));
      choices.append(item);
    }
    detail.append(element('h3', '', t(selected.name)), element('p', '', t(selected.hint)), element('p', '', t('Status') + ' · ' + stateLabel(selected.state)));
    if (selected.observedAt !== null) detail.append(element('p', '', t('Last observation') + ' · ' + new Date(selected.observedAt).toLocaleString()));
    detail.append(...list('Controls', selected.controls), ...list('Permissions and prerequisites', selected.permissions));
    detail.append(keep ?? editorControls(selected));
    for (const action of selected.actions) detail.append(button(t(action.label), () => openAction(selected.id, action.id)));
  }

  async function load() {
    const request = ++revision;
    refresh.disabled = true;
    status.textContent = window.LastraI18n.t('Reading local provider status…');
    try {
      const next = await api.readIntegrationSetup();
      if (request !== revision || !dialog.open) return;
      if (next?.version !== 1 || !Array.isArray(next.providers)) throw new Error();
      result = next;
      render();
      status.textContent = window.LastraI18n.t('Showing local observations.');
    } catch {
      if (request === revision && dialog.open) status.textContent = window.LastraI18n.t('Integration status is unavailable.');
    } finally {
      if (request === revision) refresh.disabled = false;
    }
  }

  function open() {
    if (dialog.open) return;
    result = undefined;
    render();
    dialog.showModal();
    void load();
  }
  for (const trigger of triggers) trigger.addEventListener('click', open);
  refresh.addEventListener('click', load);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    revision++;
    detail.replaceChildren();
  });
})();
