'use strict';

(() => {
  const api = window.lastra ?? window.LastraDeckPreview?.panels;
  if (!api) return;
  const { t } = window.LastraI18n;

  const panel = document.getElementById('stats-panel');
  const navigation = document.getElementById('stats-groups');
  const readings = document.getElementById('stats-readings');
  const message = document.getElementById('stats-message');
  const date = document.getElementById('stats-date');
  const viewOptions = document.getElementById('stats-view-options');
  const layoutSelect = document.getElementById('stats-layout');
  const layoutControl = document.getElementById('stats-layout-control');
  const powerControl = document.getElementById('stats-power-mode');
  const powerView = document.getElementById('stats-power-view');
  const showUnavailable = document.getElementById('stats-show-unavailable');
  showUnavailable.checked = !window.lastra;
  const historyControl = document.getElementById('stats-history-control');
  const historySelect = document.getElementById('stats-history');
  const detailControls = document.getElementById('stats-detail-controls');
  const deviceChoice = document.getElementById('stats-device-choice');
  const deviceSelect = document.getElementById('stats-device');
  const pageControls = document.getElementById('stats-pages');
  const pageCount = document.getElementById('stats-page-count');
  const previous = document.getElementById('stats-prev');
  const next = document.getElementById('stats-next');
  const { element, graph } = window.LastraWidgetComponents;
  const { statsPage, statsScales, scaleKey, powerPairs } = window.LastraStatsLayout;
  const { chartRange, mount } = window.LastraStatsTimeline;
  const { preferredOverview } = window.LastraSensorBinding;
  const { lastReading } = window.LastraReadingTime;
  const { STATS_LAYOUTS, hasStatsLayout } = window.LastraStatsChart;
  const cards = new Map();
  const buttons = new Map();
  const numberFormat = (maximumFractionDigits = 1) => new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits });
  const sessionButton = document.getElementById('stats-session-open');
  const sessionDialog = document.getElementById('stats-session');
  const usage = document.getElementById('stats-usage');
  if (api.statsUsage && usage) {
    const track = usage.querySelector('[data-usage-track]');
    const note = usage.querySelector('[data-usage-note]');
    const rows = usage.querySelector('[data-usage-rows]');
    const clear = usage.querySelector('[data-usage-clear]');
    const controls = [...usage.querySelectorAll('input,button')];
    let period = 1, confirm = false, pending = false, timer;
    usage.hidden = false;
    function resetClear() {
      confirm = false;
      clearTimeout(timer);
      text(clear,t('Clear app time'));
    }
    function duration(ms) {
      const seconds = Math.floor(ms / 1000);
      return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
        .map(n => String(n).padStart(2,'0')).join(':');
    }
    async function update(type = 'read', data = {}) {
      if (pending || !sessionDialog.open || !usage.open) return;
      pending = true;
      resetClear();
      controls.forEach(control => { control.disabled = true; });
      try {
        const state = await api.statsUsage({ type, period, ...data });
        if (!Array.isArray(state?.rows)) throw new Error();
        track.checked = state.enabled;
        for (const input of usage.querySelectorAll('[data-remind]')) {
          input.checked = state.reminders.includes(input.dataset.remind);
        }
        for (const button of usage.querySelectorAll('[data-period]')) {
          button.setAttribute('aria-pressed',String(Number(button.dataset.period) === period));
        }
        text(note,state.failed ? t('Check local storage for app time.') : state.rows.length ? '' : t('No app time in this period.'));
        rows.replaceChildren();
        for (const game of [false,true]) {
          const group = state.rows.filter(item => item.game === game);
          if (!group.length) continue;
          const total = group.reduce((sum,item) => sum + item.ms,0);
          rows.append(element('h3','',t(game ? 'Games' : 'Apps') + ' · ' + duration(total)));
          for (const item of group) {
            const row = element('div');
            row.append(element('span','',item.name),element('strong','',duration(item.ms)));
            rows.append(row);
          }
        }
      } catch {
        rows.replaceChildren();
        text(note,t('App time unavailable'));
      } finally {
        controls.forEach(control => { control.disabled = false; });
        pending = false;
      }
    }
    usage.addEventListener('toggle', () => { if (usage.open) void update(); else resetClear(); });
    sessionDialog.addEventListener('close', () => {
      usage.open = false;
      rows.replaceChildren();
      resetClear();
    });
    usage.addEventListener('change', ({target}) => {
      if (target === track) void update('track',{enabled:track.checked});
      else if (target.dataset.remind) void update('remind',{key:target.dataset.remind,enabled:target.checked});
    });
    usage.addEventListener('click', ({target}) => {
      if (target.dataset.period) {
        period = Number(target.dataset.period);
        void update();
      } else if (target === clear) {
        if (confirm) void update('clear');
        else {
          confirm = true;
          text(clear,t('Confirm clearing all days'));
          timer = setTimeout(resetClear,5000);
        }
      }
    });
  }
  const energy = document.getElementById('stats-energy');
  const tariff = energy.querySelector('input');
  function showEnergy() {
    energy.hidden = !snapshot?.historyOptions?.length;
    if (energy.hidden || !energy.open || !sessionDialog.open) return;
    const rows = snapshot.energy ?? [];
    const price = tariff.valueAsNumber;
    const format = numberFormat(5);
    text(energy.querySelector('[data-energy-period]'),rows.length ?
      t('Complete minutes through') + ' ' + new Date(rows[0].end).toLocaleTimeString(document.documentElement.lang) :
      t('Waiting for measured input power or both CPU and GPU power.'));
    energy.querySelector('[data-energy-results]').replaceChildren(...rows.map(row => {
      const label = row.scope === 'pc' ? 'Whole PC (PSU input)' : 'CPU package + GPU';
      const range = snapshot.historyOptions.find(option => option.ms === row.range);
      const values = [t(range.label), t(label), format.format(row.kWh) + ' kWh'];
      if (Number.isFinite(price) && tariff.validity.valid) values.push(t('Cost') + ' ' + format.format(row.kWh * price));
      if (row.covered < row.range) values.push(t('Missing') + ' ' + Math.ceil((row.range-row.covered)/1000) + ' s');
      return element('p','',values.join(' · '));
    }));
  }
  energy.addEventListener('toggle',showEnergy);
  tariff.addEventListener('input',showEnergy);
  const sessionNames = { cpu: 'CPU load', gpu: 'GPU load', ram: 'RAM use', cpuTemp: 'CPU temperature',
    gpuTemp: 'GPU temperature', cpuPower: 'CPU package power', gpuPower: 'GPU measured power', fps: 'Present rate',
    fpsMin: 'Slowest frame rate', fpsLow: '1% low frame rate', frameMs: 'Mean frame time',
    frame95: '95th percentile frame time', frame99: '99th percentile frame time' };
  let gameSignature, clearGamesUntil = 0;
  function showGames(games) {
    const section = document.getElementById('game-recaps');
    section.hidden = !games;
    if (!games) return;
    const clearGames = section.querySelector('[data-game-action=games-clear]');
    clearGames.hidden = !games.rows.length;
    section.querySelector('[data-game-action=frames-folder]').hidden = !games.hasCsv;
    text(clearGames,t(clearGamesUntil > Date.now() ? 'Confirm clear' : 'Clear game history'));
    const record = section.querySelector('[data-game-record]');
    record.hidden = !games.running || !games.configured;
    record.dataset.gameAction = games.recording ? 'frames-stop' : 'frames-start';
    text(record,t(games.recording ? 'Stop frame CSV' : 'Record frame times'));
    const status = [games.running || t('No tracked game running')];
    if (!games.configured) status.push(t('Set up PresentMon to capture frame times.'));
    if (games.unavailable) status.push(t('No current frame sample'));
    if (games.error) status.push(t('Could not save game data.'));
    if (games.recording) status.push(t('Recording') + ' · CSV');
    text(section.querySelector('[data-game-state]'),status.join(' · '));
    const signature = JSON.stringify(games.rows);
    if (signature === gameSignature) return;
    gameSignature = signature;
    const cards = games.rows.map((row,index) => {
      const previous = games.rows.slice(index+1).find(item => item.app === row.app);
      const card = element('article');
      const value = (key,unit) => {
        if (!Number.isFinite(row[key])) return '—';
        const delta = Number.isFinite(previous?.[key]) ? row[key] - previous[key] : null;
        return formatter.format(row[key]) + ' ' + unit + (delta === null ? '' :
          ' (' + (delta > 0 ? '+' : '') + formatter.format(delta) + ')');
      };
      card.append(element('strong','',row.app + ' · ' + new Date(row.end).toLocaleString()),
        element('p','',Math.floor(row.seconds/60) + ' min ' + row.seconds%60 + ' s · ' +
          t('Average') + ' ' + value('fps','FPS') + ' · ' + t('1% low') + ' ' + value('low','FPS')),
        element('p','',t('Peak') + ' CPU ' + value('cpu','°C') + ' · GPU ' + value('gpu','°C')));
      if (previous) card.append(element('small','',t('Changes in brackets compare with the previous session.')));
      return card;
    });
    section.querySelector('[data-game-cards]').replaceChildren(...cards);
  }

  let busy = false, clearing = false, recording;
  function showRecording(data) {
    if (!api.statsRecording || !data || busy) return;
    recording = data;
    sessionButton.hidden = false;
    sessionButton.dataset.recording = String(data.active || Boolean(data.games?.recording));
    text(sessionButton, data.active || data.games?.recording ? '● ' + t('Session') : t('Session'));
    if (!sessionDialog.open) return;
    showEnergy();
    showGames(data.games);
    text(sessionDialog.querySelector('[data-session-summary]'), data.active || data.count
      ? [t(data.active ? 'Recording' : 'Stopped'), data.seconds + ' s', data.count + ' ' + t('Samples')].join(' · ')
      : t('Record up to one hour. Leaving Stats stops the session.'));
    for (const button of sessionDialog.querySelectorAll('[data-session-action]')) {
      const action = button.dataset.sessionAction;
      button.hidden = action === 'start' ? data.active || data.count > 0 : action === 'stop' ? !data.active : data.active || !data.count;
      if (action === 'clear') text(button, t(clearing ? 'Confirm clear' : 'Clear session'));
    }
    sessionDialog.querySelector('tbody').replaceChildren(...data.ranges.map(range => {
      const row = element('tr');
      row.append(element('th', '', t(sessionNames[range.id]) + ' (' + range.unit + ')'));
      for (const key of ['min', 'mean', 'max', 'count']) row.append(element('td', '', formatter.format(range[key])));
      return row;
    }));
  }
  sessionButton.addEventListener('click', () => {
    if (!recording || document.querySelector('dialog[open]')) return;
    clearing = false;
    text(sessionDialog.querySelector('[data-session-note]'), '');
    clearGamesUntil = 0;
    sessionDialog.showModal();
    showRecording(recording);
  });
  sessionDialog.querySelector('[data-session-close]').addEventListener('click', () => sessionDialog.close());
  sessionDialog.addEventListener('click', async event => {
    const action = event.target.dataset.sessionAction ?? event.target.dataset.gameAction;
    if (!action || busy) return;
    if (action === 'games-clear' && clearGamesUntil <= Date.now()) {
      clearGamesUntil = Date.now()+5000;
      showRecording(recording);
      return;
    }
    clearGamesUntil = 0;
    if (action === 'clear' && !clearing) { clearing = true; showRecording(recording); return; }
    clearing = false;
    const note = sessionDialog.querySelector('[data-session-note]');
    text(note, '');
    busy = true;
    try {
      const result = await api.statsRecording(action);
      if (!result?.ok) throw new Error();
      if (result.recording) recording = result.recording;
      if (action === 'export' && !result.canceled) text(note, t('CSV saved'));
    } catch { text(note, t('Could not update the diagnostic session.')); }
    finally { busy = false; showRecording(recording); }
  });
  let formatter = numberFormat();
  let voltageFormatter = numberFormat(3);
  const formatValue = ({ value, unit }) => (unit === 'V' ? voltageFormatter : formatter).format(value);
  let group = 'overview';
  let selectedDevice;
  let page = 0;
  let knownDevices = '';
  let scales;
  let snapshot;
  let preferences = { selected: null, style: 'line', layout: 'cards', revision: -1 };
  let layoutOverride;
  let historyOptions;
  let dateLocale;
  let dateFormatter;
  const timeline = mount(api, () => render(snapshot));
  const processes = window.LastraStatsProcesses.mount(api);

  function text(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }

  function card(item) {
    if (cards.has(item.id)) return cards.get(item.id);
    const title = element('h3', 'stats-label');
    const device = element('p', 'stats-device');
    const number = element('span', 'stats-value');
    const unit = element('span', 'stats-unit');
    const watts = element('span', 'stats-watts');
    watts.hidden = true;
    const headline = element('p', 'stats-headline');
    const source = element('p', 'stats-source');
    const freshness = element('details', 'stats-freshness');
    const summary = element('summary', '', t('Cached'));
    const sampleTime = element('p', 'stats-sample-time');
    freshness.hidden = true;
    freshness.append(summary, sampleTime);
    headline.append(number, unit, watts);
    const history = graph(item.name + ' over the last 60 seconds');
    const scale = element('span', 'stats-scale');
    const dashboard = element('button', 'stats-grafana', 'Grafana');
    dashboard.type = 'button';
    dashboard.hidden = true;
    const chartFooter = element('div', 'stats-chart-footer');
    chartFooter.append(dashboard, scale);
    const chart = element('div', 'stats-chart');
    const comparisonLegend = element('div', 'stats-comparison-legend');
    const legendRows = Array.from({ length: 4 }, (_, index) => {
      const root = element('span', 'stats-series-key');
      root.dataset.series = String(index);
      const name = element('span', 'stats-series-name');
      const value = element('span', 'stats-series-value');
      root.append(name, value);
      return { root, name, value };
    });
    comparisonLegend.hidden = true;
    comparisonLegend.append(...legendRows.map(({ root }) => root));
    chart.append(history.element, comparisonLegend, chartFooter);
    const root = element('article', 'stats-card');
    root.append(title, device, headline, chart, source, freshness);
    const value = { root, title, device, number, unit, watts, source, freshness, summary, sampleTime, history, scale, dashboard,
      comparisonLegend, legendRows };
    dashboard.addEventListener('click', () => { void timeline?.openDashboard(value.range); });
    cards.set(item.id, value);
    return value;
  }

  function updateCard(item, now, distinguishDevice = false, overlays = [], powerView = false) {
    const current = card(item);
    const { root, title, device, number, unit, watts, source, freshness, summary, sampleTime, history, scale, dashboard,
      comparisonLegend, legendRows } = current;
    const available = item.status !== 'unavailable';
    root.dataset.state = item.status;
    root.dataset.group = item.group;
    const label = t(group === 'overview' && item.group === 'display' ? 'Display refresh rate' : item.name);
    text(title, label);
    if (title.title !== label) title.title = label;
    const deviceLabel = distinguishDevice ? `${item.device} · ${item.deviceId}` : item.device ?? '';
    text(device, group === 'overview' || group === 'power' ? deviceLabel : '');
    if (device.title !== deviceLabel) device.title = deviceLabel;
    text(number, available ? formatValue(item) : 'N/A');
    text(unit, available ? item.unit : '');
    const power = powerView ? overlays[0] : overlays.some(({ unit }) => unit === 'W') ? null : item.watts;
    watts.hidden = !power || power.status === 'unavailable';
    if (!watts.hidden) {
      const value = formatter.format(power.value) + ' W';
      watts.dataset.state = power.status;
      text(watts, value);
      const freshness = power.status === 'stale' ? ' · ' + t('Cached') : '';
      watts.title = [t('Measured power') + freshness, lastReading(power.sampledAt ?? power.at)].filter(Boolean).join(' · ');
      watts.setAttribute('aria-label', watts.title + ' · ' + value);
    }
    const detailText = available ? item.source : t(item.reason || 'The selected sensor is disconnected.');
    text(source, detailText);
    source.title = detailText;
    const cached = item.status === 'stale';
    if (cached) {
      text(summary, t('Cached'));
      const detail = lastReading(item.at) || 'Update time unavailable';
      text(sampleTime, detail);
      if (summary.title !== detail) {
        summary.title = detail;
        summary.setAttribute('aria-description', detail);
      }
      freshness.hidden = false;
    } else if (!freshness.hidden) {
      freshness.open = false;
      freshness.hidden = true;
      text(sampleTime, '');
      summary.removeAttribute('title');
      summary.removeAttribute('aria-description');
    }
    const compared = overlays.length > 0;
    const series = [item, ...overlays];
    const unitScales = compared ? statsScales(series, ({ unit }) => unit) : null;
    const windowMs = Math.max(60_000, ...series.map(({ chartWindow }) => chartWindow ?? 60_000));
    current.range = chartRange(now, windowMs);
    const lines = series.map((reading, index) => {
      const points = reading.points;
      const count = points.filter(([, value]) => Number.isFinite(value)).length;
      const { low, high } = (compared ? unitScales.get(reading.unit) : scales.get(scaleKey(reading))) ?? { low: 0, high: 1 };
      const style = compared && count === 1 ? 'points' : index ? 'line' : preferences.style;
      return { points, count, low, high, style, stale: reading.status === 'stale',
        range: { low, ...current.range }, expiresAfter: reading.chartGap ?? reading.maxAge };
    });
    const first = lines[0];
    const singleSample = preferences.style === 'bars' || preferences.style === 'points';
    history.element.toggleAttribute('data-empty', !lines.slice(1).some(({ count }) => count) && first.count < (singleSample || compared ? 1 : 2));
    scale.hidden = compared || first.count < 2;
    const scaleLabel = (line, unit) => `${formatter.format(line.low)}–${formatter.format(line.high)} ${unit}`;
    text(scale, scaleLabel(first, item.unit));
    const rangeLabel = series.find(({ chartLabel }) => chartLabel)?.chartLabel;
    const chartLabel = rangeLabel ? `${t(rangeLabel)}, ${t('Averages')}` : t('Last minute');
    history.update(first.points, first.high, first.expiresAfter, first.range, first.style);
    history.setOverlays(lines.slice(1));
    comparisonLegend.hidden = !compared;
    comparisonLegend.toggleAttribute('data-power', powerView);
    const legends = [];
    for (const [index, entry] of legendRows.entries()) {
      const reading = series[index];
      entry.root.hidden = !compared || !reading;
      if (entry.root.hidden) continue;
      const name = powerView ? t(index ? 'Power' : 'Load') : t(reading.name);
      const value = Number.isFinite(reading.value) && reading.status !== 'unavailable'
        ? `${formatValue(reading)} ${reading.unit}` : t('Unavailable');
      const axis = lines[index].count ? scaleLabel(lines[index], reading.unit) : t('History unavailable');
      const freshness = reading.status === 'stale' ? t('Cached') : '';
      const recent = windowMs > 60_000 && !reading.chartWindow ? t('Last minute') : '';
      const detail = [name, reading.device, value, axis, freshness, recent].filter(Boolean).join(' · ');
      text(entry.name, name);
      text(entry.value, powerView ? axis : lines[index].count ? `${value} · ${axis}` : value);
      if (entry.root.title !== detail) entry.root.title = detail;
      entry.root.dataset.state = reading.status;
      legends.push(detail);
    }
    const events = timeline?.draw(history.element, current.range) ?? 0;
    const annotations = events ? `, ${events} timeline ${events === 1 ? 'event' : 'events'}` : '';
    const scalesLabel = compared ? legends.join('. ') : scale.textContent;
    history.element.setAttribute('aria-label', `${label}, ${chartLabel}, ${scalesLabel}${annotations}`);
    dashboard.hidden = !timeline?.canOpenDashboard;
    if (!dashboard.hidden) dashboard.setAttribute('aria-label', `Open ${label}, ${chartLabel}, in Grafana`);
    return root;
  }

  function updateNavigation(groups) {
    for (const [id, label] of Object.entries({ overview: 'Overview', ...groups })) {
      if (!buttons.has(id)) {
        const button = element('button', 'stats-group', t(label));
        button.type = 'button';
        button.addEventListener('click', () => {
          void api.selectStatsTab?.(id).catch(() => {});
          selectTab(id);
        });
        buttons.set(id, button);
        navigation.insertBefore(button, timeline?.trigger ?? null);
      }
      text(buttons.get(id), t(label));
      buttons.get(id).setAttribute('aria-pressed', String(group === id));
    }
  }

  function selectTab(id) {
    if (group === id) return;
    group = id;
    selectedDevice = undefined;
    page = 0;
    render(snapshot);
    feed.reload();
  }

  function renderHistory(options) {
    historyControl.hidden = group !== 'overview' || !options.length;
    const signature = JSON.stringify([document.documentElement.lang, options]);
    if (signature === historyOptions) return;
    historyOptions = signature;
    const wanted = historySelect.value;
    historySelect.replaceChildren(...[{ ms: 60_000, label: 'Last minute' }, ...options].map(({ ms, label }) => {
      const option = element('option', '', t(label));
      option.value = String(ms);
      return option;
    }));
    historySelect.value = options.some(({ ms }) => String(ms) === wanted) ? wanted : '60000';
  }

  function renderDetailControls(detail) {
    const { devices, selected, pageCount: count } = detail;
    const showDevice = devices.length > 1 || Boolean(devices[0]?.id);
    const signature = JSON.stringify(devices);
    if (signature !== knownDevices) {
      knownDevices = signature;
      const labels = new Map();
      for (const { name } of devices) labels.set(name, (labels.get(name) ?? 0) + 1);
      const instances = new Map();
      deviceSelect.replaceChildren(...devices.map(({ id, name }) => {
        const index = (instances.get(name) ?? 0) + 1;
        instances.set(name, index);
        const option = element('option', '', labels.get(name) > 1 ? `${name} (${index})` : name);
        option.value = id;
        return option;
      }));
    }
    const readingPages = count > 1;
    deviceChoice.hidden = !showDevice;
    deviceSelect.value = selected ?? '';
    pageControls.hidden = !readingPages;
    detailControls.hidden = !showDevice && !readingPages;
    previous.disabled = page === 0;
    next.disabled = page >= count - 1;
    text(pageCount, `${page + 1} / ${count}`);
  }

  function syncChildren(parent, children) {
    children.forEach((child, index) => {
      if (parent.children[index] !== child) parent.insertBefore(child, parent.children[index] ?? null);
    });
    while (parent.children.length > children.length) parent.lastElementChild.remove();
  }

  function syncPreferences(next) {
    if (!(next?.revision > preferences.revision)) return;
    preferences = next;
    layoutOverride = undefined;
  }

  function localizeLayouts() {
    layoutSelect.replaceChildren(...Object.entries(STATS_LAYOUTS).map(([id, label]) => new Option(t(label), id)));
  }
  localizeLayouts();

  function render(state) {
    syncPreferences(state?.preferences);
    if (state?.groups && state !== snapshot) {
      snapshot = state;
      scales = statsScales([...state.overview, ...state.readings]);
    }
    let info = state?.status === 'loading' ? 'Reading telemetry…' : state?.error
      || (group === 'frames' ? snapshot?.frameStatus : '');
    if (!snapshot) {
      text(message, t(info));
      message.hidden = !info;
      return;
    }
    updateNavigation(snapshot.groups);
    showRecording(snapshot.recording);
    renderHistory(snapshot.historyOptions ?? []);
    viewOptions.hidden = false;
    const layout = layoutOverride ?? preferences.layout ?? 'cards';
    const combined = group === 'power' && powerView.value === 'combined';
    const customOverview = group === 'overview' && Array.isArray(preferences.wide);
    layoutSelect.value = layout;
    layoutControl.hidden = combined;
    powerControl.hidden = group !== 'power';
    readings.dataset.layout = combined ? 'charts' : layout;
    readings.toggleAttribute('data-combined-power', combined);
    readings.dataset.mode = ['overview', 'power'].includes(group) ? group : 'details';
    readings.toggleAttribute('data-custom-overview', customOverview);
    const now = api.fixtureTime ?? Date.now();
    const visibleItems = (items) => showUnavailable.checked ? items
      : items.filter(({ id, status }) => id === 'cpuTemp' || status !== 'unavailable');
    if (group === 'overview') {
      const preferred = preferredOverview(snapshot, preferences.selected);
      const items = preferences.selected === null ? visibleItems(preferred) : preferred;
      const comparisons = new Map((preferences.series ?? []).map(({ id, readings }) => [id, preferredOverview(snapshot, readings)]));
      const graphed = [...items, ...[...comparisons.values()].flat()];
      timeline?.setRange(chartRange(now, Math.max(60_000, ...graphed.map((item) => item.chartWindow ?? 60_000))));
      detailControls.hidden = true;
      readings.toggleAttribute('data-compact-selection', !customOverview && items.length < 5);
      readings.style.setProperty('--stats-selection-columns', String(Math.max(1, items.length)));
      readings.style.setProperty('--stats-selection-rows', String(Math.max(1, Math.ceil(items.length / 2))));
      syncChildren(readings, items.map((item) => {
        const sameName = item.device && item.deviceId
          && items.some((other) => item.device === other.device && other.deviceId && item.deviceId !== other.deviceId);
        const card = updateCard(item, now, sameName, comparisons.get(item.id));
        card.toggleAttribute('data-wide', customOverview && preferences.wide.includes(item.id));
        return card;
      }));
    } else if (group === 'power') {
      readings.removeAttribute('data-compact-selection');
      detailControls.hidden = true;
      timeline?.setRange(chartRange(now));
      const items = snapshot.readings.filter((item) => item.group === 'power');
      syncChildren(readings, combined
        ? powerPairs(items).filter(({ load, watts }) => visibleItems([load, watts]).length)
          .map(({ load, watts }) => updateCard(load, now, false, [watts], true))
        : visibleItems(items).map((item) => updateCard(item, now)));
    } else {
      readings.removeAttribute('data-compact-selection');
      timeline?.setRange(chartRange(now));
      const detail = statsPage(visibleItems(snapshot.readings), group, selectedDevice, page);
      selectedDevice = detail.selected;
      page = detail.page;
      renderDetailControls(detail);
      readings.style.setProperty('--stats-columns', String(Math.max(4, detail.items.length)));
      syncChildren(readings, detail.items.map((item) => updateCard(item, now)));
    }
    if (!readings.childElementCount && !info) info = 'No readings available in this group. Turn on Show unavailable for details.';
    text(message, t(info));
    message.hidden = !info;
    const ids = new Set([...snapshot.overview, ...snapshot.readings, ...(preferences.selected ?? [])].map(({ id }) => id));
    for (const id of cards.keys()) if (!ids.has(id)) cards.delete(id);
  }

  deviceSelect.addEventListener('change', () => {
    selectedDevice = deviceSelect.value;
    page = 0;
    render(snapshot);
  });
  previous.addEventListener('click', () => { page--; render(snapshot); });
  next.addEventListener('click', () => { page++; render(snapshot); });
  showUnavailable.addEventListener('change', () => { page = 0; render(snapshot); });
  powerView.addEventListener('change', () => render(snapshot));
  layoutSelect.addEventListener('change', () => {
    if (hasStatsLayout(layoutSelect.value)) layoutOverride = layoutSelect.value;
    render(snapshot);
  });

  const feed = window.createVisibleFeed(() => api.readStats(group === 'overview' ? Number(historySelect.value) : undefined), render,
    { interval: 1_000, error: 'Could not read telemetry.' });
  document.addEventListener('lastra-language', () => {
    formatter = numberFormat();
    voltageFormatter = numberFormat(3);
    localizeLayouts();
    render(snapshot);
  });
  historySelect.addEventListener('change', () => feed.reload());
  let visible = false;
  let sessionBlocked = document.getElementById('windows-session-cover').open;
  function refresh() {
    const next = !panel.hidden && !document.hidden && !sessionBlocked;
    if (visible === next) return;
    visible = next;
    feed.setVisible(next);
    timeline?.setVisible(next);
    processes?.setVisible(next);
    if (!next) {
      if (sessionDialog.open) sessionDialog.close();
      void api.stopStats().catch(() => {});
    }
  }

  function setOpen(open) {
    if (panel.hidden === !open) return;
    window.LastraDeckViews.setPanel(panel, open);
    refresh();
  }

  function updateDate(now, locale) {
    if (!dateFormatter || dateLocale !== locale) {
      dateLocale = locale;
      dateFormatter = new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' });
    }
    text(date, dateFormatter.format(now));
  }

  panel.addEventListener('lastra:close-view', () => setOpen(false));
  document.addEventListener('visibilitychange', refresh);
  document.addEventListener('lastra:session-blocked', ({ detail }) => {
    sessionBlocked = detail;
    refresh();
  });
  timeline?.setViewOnly(document.getElementById('stage').hasAttribute('data-view-only'));
  document.addEventListener('lastra:view-only', ({ detail }) => {
    timeline?.setViewOnly(detail);
    render(snapshot);
  });
  const stopPreferences = api.onStatsPreferences?.((next) => {
    syncPreferences(next);
    if (visible) render(snapshot);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !event.defaultPrevented && !panel.hidden && !document.querySelector('dialog[open]')) setOpen(false);
  });
  window.addEventListener('pagehide', () => {
    feed.destroy();
    timeline?.setVisible(false);
    stopPreferences?.();
    processes?.setVisible(false);
    if (visible) void api.stopStats().catch(() => {});
  });
  window.LastraStats = { setOpen, updateDate, selectTab };
})();
