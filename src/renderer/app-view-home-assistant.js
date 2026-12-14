'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  const labels = {
    loading: 'Reading devices…', setup: 'Choose Edit connection to add rooms and devices.',
    unavailable: 'Home Assistant unavailable', busy: 'Reading device state…',
    offline: 'No devices available. Check the connection and permissions.',
  };

  function mount(container, read, dispatch) {
    const root = element('section', 'ha-view');
    const bar = element('header', 'ha-bar');
    const filters = element('div', 'ha-bar');
    const status = element('p', 'app-view-secondary');
    const discovery = element('div', 'ha-bar');
    const question = element('div', 'ha-bar ha-question');
    const cards = element('div', 'ha-cards');
    status.setAttribute('role','status');
    question.setAttribute('role','group');
    root.append(bar, status, discovery, question, filters, cards);
    container.replaceChildren(root);
    let visible = false, busy = false, selection = 'all', latest, pending, timeout, signature;
    let generation = 0;

    function clearPrompt(cancel = false) {
      clearTimeout(timeout);
      if (cancel && pending) void dispatch({ action: 'cancel' }, true);
      pending = null;
      question.replaceChildren();
    }

    async function send(command, text = '') {
      if (!visible || busy) return;
      clearPrompt(!command.confirmation);
      const current = generation;
      busy = cards.inert = true;
      try {
        const result = await dispatch(latest?.local ? { ...command, config: latest.config } : command);
        if (!visible || current !== generation) return;
        if (result?.challenge) {
          pending = command;
          question.append(element('strong', '', text),
            button(t('Confirm'), () => send({ ...command, confirmation: result.challenge })),
            button(t('Cancel'), () => clearPrompt(true)));
          timeout = setTimeout(() => clearPrompt(true), 11000);
          question.scrollIntoView({ block: 'nearest' });
        } else if (command.action === 'control' || latest?.local) {
          if (result?.sent) status.textContent = t('Reading device state…');
          signature = null;
          feed.reload();
        }
      } finally { busy = cards.inert = false; }
    }

    function draw() {
      const rows = latest.rows ?? [];
      filters.replaceChildren();
      cards.replaceChildren();
      if (!rows.length) return;
      const groups = new Map([['all', t('All rooms')], ['stars', t('Favourites')], ['scenes', t('Scenes')]]);
      if (!latest.local) groups.set('summary',t('Room overview'));
      for (const row of rows) groups.set('room-' + row.room, row.room);
      if (!groups.has(selection)) selection = 'all';
      for (const [id,label] of groups) {
        filters.append(button(label, () => { clearPrompt(true); selection = id; draw(); }, { pressed: selection === id }));
      }
      if (selection === 'summary') {
        for (const [id,label] of groups) {
          if (!id.startsWith('room-')) continue;
          const room = rows.filter(row => row.room === label);
          const online = room.filter(row => row.available);
          const activeLights = online.filter(row => row.domain === 'light' && row.state === 'on');
          const lights = online.filter(row => row.domain === 'light');
          const card = element('article', 'ha-card');
          card.dataset.available = String(online.length > 0);
          card.append(element('strong','',label),
            element('small','app-view-secondary',t('Available') + ' ' + online.length + ' / ' + room.length));
          if (lights.length) card.append(element('p','ha-state',t('Lights on') + ' ' + activeLights.length + ' / ' + lights.length));
          for (const sensor of online) {
            if (!['sensor','binary_sensor','climate'].includes(sensor.domain)) continue;
            const values = [sensor.name,sensor.state,...sensor.details].join(' · ');
            card.append(element('p','ha-state',values));
          }
          card.append(button(t('View room'), () => { clearPrompt(true); selection=id; draw(); }, {label:t('View room') + ' · ' + label}));
          cards.append(card);
        }
        return;
      }
      for (const row of rows) {
        if (!(selection === 'all' || (selection === 'stars' && row.favourite) ||
            (selection === 'scenes' && row.domain === 'scene') || selection === 'room-' + row.room)) continue;
        const card = element('article', 'ha-card');
        card.dataset.available = String(row.available);
        const heading = element('header', 'ha-heading');
        heading.append(element('strong', '', (row.favourite ? '★ ' : '') + row.name),
          element('small', 'app-view-secondary', row.room));
        const values = [row.available ? row.state : t('Unavailable'), ...row.details];
        card.append(heading, element('p', 'ha-state', values.join(' · ')));
        const actions = element('div', 'ha-bar');
        for (const choice of row.controls) {
          const label = t(choice.label);
          const title = row.name + ' · ' + label;
          actions.append(button(label, () => send({ action: 'control', id: row.id,
            revision: row.revision, control: choice.id }, title), { label: title }));
        }
        if (row.pair) {
          const label = row.pair === 'forget' ? t('Forget bridge') : t('Pair after pressing the device button');
          actions.append(button(label, () => send({ action: row.pair, id: row.id, binding: row.binding })));
        }
        if (actions.childElementCount) card.append(actions);
        cards.append(card);
      }
      if (!cards.childElementCount) cards.append(element('p', '', t('No matching devices')));
    }

    function render(state) {
      const next = JSON.stringify(state);
      if (signature === next) return;
      signature = next;
      latest = state;
      if (pending && !latest.rows?.some(row => row.revision === pending.revision && row.id === pending.id)) clearPrompt(true);
      status.textContent = state.message || state.error || (state.status === 'ready'
        ? t('Available') + ' ' + state.rows.filter(row => row.available).length + ' / ' + state.rows.length
        : t(labels[state.status] || labels.unavailable));
      bar.replaceChildren(button(t('Edit connection'), () => send({ action: 'configure' })));
      discovery.replaceChildren();
      if (state.local) {
        if (state.status === 'setup') status.textContent = t('Edit the connection to enable a light or a discovery provider.');
        for (const kind of state.discover ?? []) {
          bar.append(button(t('Search LAN') + ' · ' + kind, () => send({ action: 'discover', kind })));
        }
        for (const peer of state.found ?? []) discovery.append(element('p', 'app-view-secondary',
          [peer.kind, peer.host, peer.serial].filter(Boolean).join(' · ')));
        if (state.found && !state.found.length && state.searched) discovery.append(element('p', '', t('No lights found')));
      }
      if (state.revision) bar.append(button(t('Open dashboard'), () => send({ action: 'dashboard', revision: state.revision })));
      draw();
    }

    const feed = window.createVisibleFeed(read, render, { interval: 10000, error: t(labels.unavailable) });
    function setVisible(value) {
      if (visible === value) return;
      visible = value;
      generation++;
      feed.setVisible(value);
      if (!value) {
        clearPrompt();
        void dispatch({ action: 'stop' }, true);
      }
    }
    return { setVisible, destroy: () => setVisible(false) };
  }

  window.LastraHomeAssistant = { mount };
}
