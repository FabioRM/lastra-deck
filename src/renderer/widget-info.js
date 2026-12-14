'use strict';

{
  const { element, button } = window.LastraDom;
  const { catalog } = window.LastraWidgetLayout;
  const api = window.lastra ?? window.LastraDeckPreview;
  const t = value => window.LastraI18n?.t(value) ?? value;
  const time = at => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const kinds = { 'feed-list': 'rss', 'json-value': 'json', 'air-quality': 'air' };

  function topic(type, settings) {
    const share = window.LastraWidgetProviders.information;
    if (type === 'simhub') return share('simhub', () => api.readWidgetSource('simhub', 0));
    if (type === 'world-clock') return share('clock', Date.now);
    if (type === 'next-event') return share('agenda', async () => (await api.dashboardAgenda({ type: 'read' })).state);
    const kind = kinds[type];
    const slot = settings.slot ?? 0;
    if (kind) return share(kind + slot, () => api.readWidgetSource(kind, slot));
    return share('weather', () => api.readFeeds(), api.onFeeds);
  }

  function describe(type, settings, sample) {
    const title = t(catalog[type].name);
    const missing = { title, value: t('Unavailable') };
    if (type === 'world-clock') {
      const zone = settings.zone;
      const date = new Date(sample ?? Date.now());
      const timeZone = zone === 'local' ? undefined : zone;
      return { title: t(catalog[type].fields.zone.choices[zone]),
        value: date.toLocaleTimeString([], { timeZone, hour: '2-digit', minute: '2-digit', hour12: settings.format === '12' }),
        note: date.toLocaleDateString([], { timeZone, weekday: 'short', day: 'numeric', month: 'short' }) };
    }
    if (!sample) return missing;
    if (type === 'next-event') {
      const event = sample.event;
      if (!event) return { title, value: t(({ setup: 'Choose a calendar', empty: 'No upcoming events' })[sample.status] ?? 'Unavailable') };
      return { title: event.active ? t('In progress') : title,
        value: new Date(event.startAt).toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' · ' +
          (event.allDay ? t('All day') : time(event.startAt) + ' – ' + time(event.endAt)),
        note: settings.detail === 'title' ? event.title : '' };
    }
    if (type === 'weather' || type === 'forecast') {
      const weather = sample.weather;
      if (weather?.latitude == null) return { title, value: t('Set location in Feeds') };
      if (!weather.line) return missing;
      const at = sample.updatedAt?.weather;
      const metadata = { title: weather.place || title, at, stale: Date.now() - at > 10 * 60000,
        note: weather.provider === 'openweather' ? 'OpenWeather' : 'Open-Meteo' };
      if (type === 'weather') return { ...metadata, value: weather.line };
      const days = weather.forecast ?? (Number.isFinite(weather.low) && Number.isFinite(weather.high) ?
        [{ index: 0, low: weather.low, high: weather.high, label: weather.label }] : []);
      if (!days.length) return missing;
      return { ...metadata, rows: days.slice(0, settings.days).map(day => ({
        title: [t(['Today', 'Tomorrow', 'Day 3'][day.index]), day.low + '° – ' + day.high + '°', day.label].filter(Boolean).join(' · '),
      })) };
    }
    if (sample.status === 'setup') return { title, value: t(type === 'air-quality' ? 'Set Open-Meteo location' : 'Configure source slot') };
    if (sample.status === 'invalid') return { title, value: t('Invalid widget sources') };
    if (sample.status === 'unavailable') return { title, value: t(sample.error || 'Unavailable') };
    const metadata = { title: sample.label, at: sample.at, stale: sample.status === 'stale', note: sample.error };
    if (type === 'air-quality') {
      const index = sample[settings.scale];
      return { ...metadata, note: 'CAMS · Open-Meteo', value: index == null ? missing.value :
        settings.scale.toUpperCase() + ' AQI ' + Math.round(index) };
    }
    if (type === 'json-value') return { ...metadata, value: sample.value };
    return sample.rows.length ? { ...metadata, rows: sample.rows.slice(0, settings.count) } :
      { ...metadata, value: t('No matching entries') };
  }

  function telemetry(settings, preview) {
    const root = element('article', 'lastra-widget widget-info race-data');
    const heading = element('header', 'widget-header');
    const flags = element('strong', 'race-flags');
    const primary = element('strong', 'widget-info-value');
    const secondary = element('span', 'widget-source');
    heading.append(element('h3', 'widget-title', preview ? t('Sample') : 'SimHub'), flags);
    root.append(heading, primary, secondary);
    const names = { yellow: t('Yellow'), green: t('Green'), black: t('Black'), white: t('White'),
      orange: t('Orange'), blue: t('Blue'), checkered: t('Checkered') };
    let stop;
    function write(node, value) { if (node.textContent !== value) node.textContent = value; }
    function draw(sample) {
      const ready = sample?.status === 'ready';
      const colors = ready ? sample.flags : [];
      const marker = colors.map(color => names[color]).join(' · ');
      const detail = settings.detail;
      const engine = ready ? sample.gear + ' · ' + sample.rpm + ' RPM' : '';
      const delta = ready && sample.delta != null ? (sample.delta >= 0 ? '+' : '') + sample.delta.toFixed(3) + ' s' : '—';
      const fuel = ready && sample.fuel != null ? sample.fuel.toFixed(1) + ' L' : '—';
      const stint = 'Δ ' + delta + ' · ' + fuel;
      const flag = colors[0] ?? '';
      if (root.dataset.flag !== flag) root.dataset.flag = flag;
      write(flags, detail === 'flags' ? '' : marker);
      write(primary, !ready ? t('Waiting for SimHub') : detail === 'stint' ? stint :
        detail === 'flags' ? marker || t('No flag') : engine);
      write(secondary, ready && detail === 'all' ? stint : '');
    }
    return { root, draw, setVisible(value) {
      if (value && !stop) { draw(null); stop = topic('simhub', settings).subscribe(draw); }
      if (!value) { stop?.(); stop = undefined; }
    } };
  }

  function card({ type, settings }, preview = false) {
    if (type === 'simhub') return telemetry(settings, preview);
    const root = element('article', 'lastra-widget widget-info');
    let stop, signature;
    function draw(sample) {
      const model = describe(type, settings, sample);
      const next = JSON.stringify(model);
      if (signature === next) return;
      signature = next;
      const { title, value, note, at, stale, rows } = model;
      const heading = element('header', 'widget-header');
      heading.append(element('h3', 'widget-title', title));
      const stamp = [preview && t('Sample'), stale && t('Stale'), at && time(at)].filter(Boolean).join(' · ');
      if (stamp) heading.append(element('span', stale ? 'widget-badge' : 'widget-source', stamp));
      root.replaceChildren(heading);
      if (value) root.append(element('strong', 'widget-info-value', value));
      if (rows) {
        const list = element('div', 'widget-info-list');
        for (const row of rows) {
          const item = row.token ? button(row.title, async () => {
            try { if (await api.openWidgetEntry(settings.slot, row.token)) return; } catch { /* expired or disabled */ }
            item.textContent = t('Entry unavailable');
          }, { className: 'widget-info-row', disabled: stale || preview }) : element('div', 'widget-info-row', row.title);
          item.title = row.title;
          list.append(item);
        }
        root.append(list);
      }
      if (note) root.append(element('span', 'widget-source', note));
    }
    return { root, draw, setVisible(value) {
      if (value && !stop) stop = topic(type, settings).subscribe(draw);
      if (!value) { stop?.(); stop = undefined; }
    } };
  }

  function preview(type, settings) {
    const widget = card({ type, settings }, true);
    const now = Date.now();
    const weather = { latitude: 45, place: 'Torino', line: '18° · Cloudy',
      forecast: [0, 1, 2].map(index => ({ index, low: 10 + index, high: 18 + index, label: 'Cloudy' })) };
    widget.draw(({ simhub: { status: 'ready', gear: '4', rpm: 6350, fuel: 28.5, delta: -0.216, flags: ['yellow'] }, weather: { weather }, forecast: { weather }, 'world-clock': now,
      'next-event': { event: { title: 'Review', startAt: now, endAt: now + 1800000 } },
      'air-quality': { label: 'Torino', eu: 24, us: 42 }, 'json-value': { label: 'Slot ' + settings.slot, value: '38%' },
      'feed-list': { label: 'Slot ' + settings.slot, rows: ['Release notes', 'New episode', 'Weekly update'].map(title => ({ title, token: 'sample' })) },
    })[type]);
    return widget.root;
  }

  const renderers = Object.fromEntries(Object.keys(catalog).filter(key => catalog[key].information).map(key => [key, card]));
  window.LastraInfoWidgets = { preview, renderers };
}
