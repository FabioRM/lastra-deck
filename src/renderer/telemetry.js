'use strict';

{
  // Lucide icons (ISC license): cpu, memory-stick and gpu.
  const ICONS = {
    cpu: [['path', { d: 'M12 20v2M12 2v2M17 20v2M17 2v2M2 12h2M2 17h2M2 7h2M20 12h2M20 17h2M20 7h2M7 20v2M7 2v2' }],
      ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2 }], ['rect', { x: 8, y: 8, width: 8, height: 8, rx: 1 }]],
    ram: [['path', { d: 'M12 12v-2M12 18v-2M16 12v-2M16 18v-2M2 11h1.5M20 18v-2M20.5 11H22M4 18v-2M8 12v-2M8 18v-2' }],
      ['rect', { x: 2, y: 6, width: 20, height: 10, rx: 2 }]],
    gpu: [['path', { d: 'M2 17h18a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2H2M2 21V3M7 17v3a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-3' }],
      ['circle', { cx: 16, cy: 11, r: 2 }], ['circle', { cx: 8, cy: 11, r: 2 }]],
  };
  const readings = [
    { metric: 'cpu', label: 'CPU', temperatureMetric: 'cpuTemp' },
    { metric: 'ram', label: 'RAM' },
    { metric: 'gpu', label: 'GPU', temperatureMetric: 'gpuTemp' },
  ];

  function icon(metric) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('class', 'telemetry-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const [name, attributes] of ICONS[metric]) {
      const shape = document.createElementNS(namespace, name);
      for (const [attribute, value] of Object.entries(attributes)) shape.setAttribute(attribute, String(value));
      svg.append(shape);
    }
    return svg;
  }

  function unitNode(className) {
    const node = document.createElement('span');
    node.className = className;
    return node;
  }

  function createTelemetry() {
    const container = document.getElementById('telemetry-readings');
    const { lastReading, readingClock } = window.LastraReadingTime;
    const { DEFAULT_APPEARANCE, normalizeAppearance, telemetryLevel } = window.LastraAppearance;
    let appearance = DEFAULT_APPEARANCE;
    let latest = {};
    const rows = readings.map((reading) => {
      const row = document.createElement('div');
      row.className = 'telemetry-reading';
      // One row as wide as the reading below: the label at its start and the second reading at its end, so the
      // second reading's width never moves the label. Without a second reading the label is centred.
      const labelNode = document.createElement('dt');
      const label = document.createElement('span');
      label.className = 'telemetry-label';
      const caption = document.createTextNode('');
      label.append(icon(reading.metric), caption);
      labelNode.append(label);
      const secondary = reading.temperatureMetric && document.createElement('span');
      const secondaryDigits = secondary && document.createTextNode('');
      const secondaryUnit = secondary && unitNode('telemetry-secondary-unit');
      if (secondary) {
        secondary.className = 'telemetry-secondary';
        secondary.hidden = true;
        secondary.append(secondaryDigits, secondaryUnit);
        labelNode.append(secondary);
      }
      const valueNode = document.createElement('dd');
      const text = document.createElement('span');
      const digits = document.createTextNode('');
      const unit = unitNode('telemetry-unit');
      text.append(digits, unit);
      valueNode.append(text);
      row.append(labelNode, valueNode);
      container.append(row);
      return { ...reading, row, labelNode, caption, secondary, secondaryDigits, secondaryUnit, valueNode, digits, unit,
        setting: reading.metric + 'Readout', mainSetting: reading.metric + 'Main' };
    });

    /** Load or temperature of one metric, with its own clock, level and display text. */
    function measure(sample, key, now) {
      const temperature = key.endsWith('Temp');
      const value = sample[key];
      const available = Number.isFinite(value);
      const { at, maxAge } = readingClock(sample, key);
      const stale = available && Number.isFinite(at) && now - at >= maxAge;
      // Loads fill the gauge from 0 to 100%, temperatures from 0 to 100 °C.
      const amount = !available ? null : temperature ? Math.round(value) : Math.round(Math.max(0, Math.min(1, value)) * 100);
      return { temperature, available, stale, at, amount, fraction: amount === null ? 0 : Math.max(0, Math.min(100, amount)) / 100,
        level: available ? telemetryLevel(temperature ? 'temperature' : 'load', amount) : '' };
    }

    function render(sample) {
      latest = sample;
      const now = Date.now();
      for (const entry of rows) {
        const { metric, label, temperatureMetric, row, labelNode, caption, secondary, secondaryDigits, secondaryUnit,
          valueNode, digits, unit, setting, mainSetting } = entry;
        const temperatureFirst = Boolean(temperatureMetric) && appearance[mainSetting] === 'temperature';
        const main = measure(sample, temperatureFirst ? temperatureMetric : metric, now);
        row.dataset.state = main.available ? main.stale ? 'stale' : 'ready' : 'unavailable';
        row.dataset.main = main.temperature ? 'temperature' : 'load';
        if (main.level) row.dataset.level = main.level;
        else delete row.dataset.level;
        const labelText = main.stale ? label + ' · stale' : label;
        const title = main.available ? lastReading(main.at) : '';
        if (row.title !== title) row.title = title;
        const maxed = !main.temperature && main.amount === 100;
        const reading = maxed ? 'MAX' : main.amount === null ? 'N/A' : String(main.amount);
        const suffix = !main.available || maxed ? '' : main.temperature ? '°C' : appearance.showPercentSigns ? '%' : '';
        const format = appearance[setting];
        if (row.dataset.readout !== format) {
          row.dataset.readout = format;
          valueNode.classList.toggle('telemetry-arc', format === 'gauge');
        }
        if (format === 'gauge') row.style.setProperty('--telemetry-angle', main.fraction * 180 + 'deg');
        row.toggleAttribute('data-maxed', maxed);
        if (caption.data !== labelText) caption.data = labelText;
        if (digits.data !== reading) digits.data = reading;
        if (unit.textContent !== suffix) unit.textContent = suffix;
        let paired = false;
        if (secondary) {
          // The other measure of the same metric; a stale or missing one is left out.
          const other = measure(sample, temperatureFirst ? metric : temperatureMetric, now);
          const shown = other.available && !other.stale;
          const secondaryText = shown ? String(other.amount) : '';
          const secondarySuffix = other.temperature ? '°C' : '%';
          if (secondaryDigits.data !== secondaryText) secondaryDigits.data = secondaryText;
          if (secondaryUnit.textContent !== secondarySuffix) secondaryUnit.textContent = secondarySuffix;
          if (shown) secondary.dataset.level = other.level;
          else delete secondary.dataset.level;
          secondary.hidden = !shown;
          paired = shown;
        }
        labelNode.toggleAttribute('data-paired', paired);
      }
    }

    (window.lastra ?? window.LastraDeckPreview)?.onDeckAppearance?.((settings) => {
      appearance = normalizeAppearance(settings);
      render(latest);
    });
    render(latest);
    return render;
  }

  window.createTelemetry = createTelemetry;
}
