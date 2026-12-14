'use strict';

{
  const { element, button } = window.LastraDom;
  const { t } = window.LastraI18n;
  function mount(root, read, dispatch) {
    const tabs = element('div', 'ha-bar');
    const status = element('p', 'app-view-secondary');
    const grid = element('section', 'ha-cards flight-panel');
    status.setAttribute('role', 'status');
    const view = element('section', 'ha-view');
    view.append(tabs, status, grid);
    root.replaceChildren(view);
    let system = 'flight', state = {}, visible = false, previous, busy = false;

    async function send(action, revision) {
      if (!visible || busy) return;
      grid.inert = busy = true;
      try {
        await dispatch({ action, revision });
      } finally {
        grid.inert = busy = false;
        previous = null;
        if (visible) feed.reload();
      }
    }

    function draw() {
      tabs.replaceChildren(...[['flight', t('Flight controls')], ['airframe', t('Gear and lights')]].map(([id, name]) =>
        button(name, () => { system = id; draw(); }, { pressed: system === id })));
      grid.replaceChildren();
      const ready = state.status === 'ready';
      const s = state.state ?? {};
      status.textContent = ready ? 'Microsoft Flight Simulator · ' + (s.ground ? t('On ground') : t('In flight'))
        : state.status === 'setup' ? t('Set LASTRA_SIMCONNECT_DLL to the local SimConnect.dll and restart Lastra.')
          : state.status === 'loading' || state.status === 'busy' ? t('Please wait…') : t('Simulator offline');
      const toggle = active => active ? t('On') : t('Off');
      function tile(id, label, value, supported = true) {
        const key = button(label, () => send(id, s.revision));
        key.classList.add('ha-card', 'flight-key');
        key.append(element('strong', '', ready && supported ? value : t('Unavailable')));
        key.disabled = !ready || !state.actions?.includes(id);
        grid.append(key);
      }
      if (system === 'flight') {
        tile('autopilot', t('Autopilot'), toggle(s.autopilot), s.hasAutopilot);
        const value = s.flaps + ' / ' + s.positions;
        tile('less', t('Retract flaps'), value, s.positions > 0);
        tile('more', t('Extend flaps'), value, s.positions > 0);
      } else {
        tile('gear', t('Landing gear handle'), s.gear ? t('Down') : t('Up'), s.retractable);
        tile('landing', t('Landing lights'), toggle(s.landing));
      }
    }
    const feed = window.createVisibleFeed(read, sample => {
      const signature = JSON.stringify(sample);
      if (previous === signature || busy) return;
      previous = signature;
      state = sample;
      draw();
    }, { interval: sample => sample?.status === 'ready' ? 800 : 3000, error: t('Simulator offline') });
    function setVisible(next) {
      if (next === visible) return;
      visible = next;
      feed.setVisible(next);
      if (!next) {
        previous = null;
        state = {};
        grid.replaceChildren();
        void dispatch({ action: 'stop' }, true);
      }
    }
    return { setVisible, destroy: () => setVisible(false) };
  }
  window.LastraFlight = { mount };
}
