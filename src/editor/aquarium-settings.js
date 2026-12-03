'use strict';

{
  const api = window.lastraEditor;
  const { t } = window.LastraI18n;
  const { SPECIES, PRESETS, CHOICES, DECORATIONS, DECORATION_LIMIT, STOCK_LIMIT, ENVIRONMENTS,
    activeHabitat, applyAquariumPreset } = window.LastraAquariumSettings;
  const fauna = window.LastraHabitatFauna;
  const scenery = window.LastraHabitatScenery;
  const { picture, show, rangeSample } = window.LastraAquariumVisuals;
  const GROUPS = { all: 'All animals', fish: 'Fish', crustaceans: 'Crustaceans', molluscs: 'Molluscs',
    reptiles: 'Reptiles', invertebrates: 'Other invertebrates' };
  const panel = document.getElementById('aquarium-settings');
  const settingsPanel = document.getElementById('desktop-settings');
  const form = document.getElementById('aquarium-preferences');
  const status = document.getElementById('aquarium-settings-status');
  const total = document.getElementById('aquarium-stock-total');
  const saveButton = document.getElementById('aquarium-save');
  const discardButton = document.getElementById('aquarium-discard');
  const previewFeeding = document.getElementById('aquarium-preview-feeding');
  const previewCanvas = document.getElementById('aquarium-preview-canvas');
  const view = window.LastraAquariumView.mount({
    canvas: previewCanvas,
    status: document.getElementById('aquarium-preview-error'),
    maxRate: 30,
    editable: true,
  });
  const counts = {};
  let environment, species, decorations, groups, translations;
  const catalogLabel = (label) => window.LastraI18n.language === 'it' ? translations?.[label] ?? t(label) : label;
  const fields = [...Object.keys(CHOICES), 'dawn', 'dusk'];
  const nightRanges = ['nightBrightness', 'glowIntensity'];
  const ranges = ['rocks', 'plants', 'algaeDensity', 'coralDensity', 'spongeDensity', 'bubbleDensity', 'brightness', ...nightRanges, 'portion'];
  const rangeSamples = Object.fromEntries(ranges.map((name) => [name,
    rangeSample(form.elements.namedItem(name), nightRanges.includes(name) ? 'nightSamples' : 'samples')]));
  const lightControls = [...document.querySelectorAll('[data-aquarium-light-preview]')];
  let lightPreview = 'auto';
  const checks = ['enabled', 'bubbles', 'touch', 'nightBioluminescence'];
  const stockGroup = document.getElementById('aquarium-stock-group');
  const stockSearch = document.getElementById('aquarium-stock-search');
  const stockedOnly = document.getElementById('aquarium-stock-populated');
  const stockEmpty = document.getElementById('aquarium-stock-empty');
  const decorMap = document.getElementById('aquarium-decor-map');
  const mapStage = decorMap.parentElement;
  const mapEmpty = document.getElementById('aquarium-map-empty');
  const placed = document.getElementById('aquarium-decor-placed');
  const decorControls = document.getElementById('aquarium-decor-controls');
  const decorKind = document.getElementById('aquarium-decor-kind');
  const decorPicture = picture('decorations', '');
  document.getElementById('aquarium-decor-picture').append(decorPicture);
  const decorSelected = document.getElementById('aquarium-decor-selected');
  const decorAdd = document.getElementById('aquarium-decor-add');
  const decorRemove = document.getElementById('aquarium-decor-remove');
  let markers = [], placedButtons = [];
  let drag, previewTimer;
  let panelLightingFrame;
  let panelLightingRequested = false;
  let highlight = false;
  let saved, draft, lastPreview;
  let dirty = false;
  let saving = false;
  let inViewport = false;
  let message = '';
  let failed = false;
  let selectedDecoration = 0;

  const presetGallery = document.getElementById('aquarium-presets');
  for (const [id, { label }] of Object.entries(PRESETS)) {
    const card = document.createElement('label');
    const option = document.createElement('input');
    Object.assign(option, { type: 'radio', name: 'preset', value: id });
    const text = document.createElement('span');
    text.dataset.aquariumLabel = label;
    card.append(option, picture('presets', id), text);
    presetGallery.append(card);
  }

  function setOptions(select, choices) {
    const selected = select.value;
    select.replaceChildren(...Object.entries(choices).map(([id, label]) => new Option(catalogLabel(label), id)));
    if (Object.hasOwn(choices, selected)) select.value = selected;
  }

  function localize() {
    for (const [name, choices] of Object.entries(CHOICES)) setOptions(form.elements.namedItem(name), choices);
    setOptions(form.elements.namedItem('environment'), ENVIRONMENTS);
    setOptions(stockGroup, groups);
    setOptions(decorKind, decorations);
    const aquatic = environment === 'aquarium';
    if (!aquatic) {
      setOptions(form.elements.namedItem('plant'), { mixed: 'Mixed vegetation', ...scenery[environment].plants });
      setOptions(form.elements.namedItem('lightTone'), { ...CHOICES.lightTone, blue: 'Cool daylight' });
    }
    previewFeeding.textContent = t(aquatic ? 'Feed the aquarium' : 'Attract animals');
    document.getElementById('aquarium-touch-label').textContent = t(aquatic ? 'Feed the aquarium on touch' : 'Attract animals on touch');
    show(decorPicture, decorKind.value, 0, environment);
    for (const label of form.querySelectorAll('[data-aquarium-label]')) label.textContent = catalogLabel(label.dataset.aquariumLabel);
  }

  function localizePage() {
    localize();
    update();
    filterStock();
    if (draft) renderDecorations();
  }

  const stock = document.getElementById('aquarium-stock');
  function selectEnvironment(id) {
    environment = id;
    const aquatic = id === 'aquarium';
    species = aquatic ? SPECIES : fauna.SPECIES[id];
    decorations = aquatic ? DECORATIONS : scenery[id].decorations;
    const presentGroups = new Set(Object.values(species).map((entry) => entry.group));
    groups = aquatic ? GROUPS : { all: 'All animals', ...Object.fromEntries(
      Object.entries(fauna.GROUPS).filter(([key]) => presentGroups.has(key))) };
    translations = aquatic ? {} : { ...fauna.ITALIAN_GROUPS, ...scenery[id].italian,
      ...Object.fromEntries(Object.values(species).map((entry) => [entry.label, entry.it])) };
    form.dataset.environment = id;
    for (const item of form.querySelectorAll('[data-aquatic]')) item.hidden = !aquatic;
    for (const item of form.querySelectorAll('[data-terrestrial]')) item.hidden = aquatic;
    stockSearch.value = '';
    stockGroup.value = 'all';
    stock.replaceChildren();
    for (const key of Object.keys(counts)) delete counts[key];
    for (const [group, name] of Object.entries(groups)) {
      if (group !== 'all') addGroup(group, name);
    }
    localize();
  }

  function addGroup(group, name) {
    const fieldset = document.createElement('fieldset');
    fieldset.dataset.aquariumGroup = group;
    const legend = document.createElement('legend');
    legend.dataset.aquariumLabel = name;
    const options = document.createElement('div');
    options.className = 'aquarium-stock-options';
    for (const [id, animal] of Object.entries(species)) {
      if (animal.group !== group) continue;
      const label = document.createElement('label');
      label.className = 'field';
      label.dataset.aquariumSpecies = id;
      const text = document.createElement('span');
      text.dataset.aquariumLabel = animal.label;
      const count = document.createElement('input');
      count.type = 'number';
      count.inputMode = 'numeric';
      count.name = id;
      count.min = '0';
      count.max = String(animal.max);
      count.step = '1';
      counts[id] = count;
      label.append(picture('species', id, 0, environment), text, count);
      options.append(label);
    }
    fieldset.append(legend, options);
    stock.append(fieldset);
  }

  function searchText(value) {
    return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  }

  function filterStock() {
    const query = searchText(stockSearch.value.trim());
    let visible = false;
    for (const group of stock.querySelectorAll('[data-aquarium-group]')) {
      let matches = 0;
      for (const label of group.querySelectorAll('[data-aquarium-species]')) {
        const id = label.dataset.aquariumSpecies;
        const { label: name } = species[id];
        label.hidden = (stockedOnly.checked && !(counts[id].valueAsNumber > 0))
          || ![name, catalogLabel(name)].some((value) => searchText(value).includes(query));
        if (!label.hidden) matches++;
      }
      group.hidden = !matches || (stockGroup.value !== 'all' && group.dataset.aquariumGroup !== stockGroup.value);
      visible ||= !group.hidden;
    }
    stockEmpty.hidden = visible || !draft;
  }

  function presentRange(output, value, name) {
    output.value = value + (name === 'rotation' ? '°' : name === 'portion' ? '' : '%');
  }

  function renderDecorations() {
    const list = activeHabitat(draft).decorations;
    selectedDecoration = Math.min(selectedDecoration, Math.max(0,list.length-1));
    markers = list.map((item, index) => {
      const piece = document.createElement('div');
      piece.className = 'aquarium-map-piece';
      const marker = document.createElement('button');
      marker.type = 'button';
      marker.dataset.decoration = index;
      marker.append(picture('decorations', item.type, 0, environment));
      const footprint = picture('footprints', item.type, 0, environment);
      piece.append(footprint, marker);
      return { piece, marker };
    });
    placedButtons = list.map((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.decoration = index;
      const name = catalogLabel(decorations[item.type]);
      button.append(picture('decorations', item.type, 0, environment), document.createTextNode(name));
      return button;
    });
    decorMap.replaceChildren(...markers.map(({ piece }) => piece));
    placed.replaceChildren(...placedButtons);
    placed.hidden = !list.length;
    mapEmpty.hidden = Boolean(list.length);
    decorAdd.disabled = list.length>=DECORATION_LIMIT;
    list.forEach(updateMarker);
    renderSelection();
  }

  function updateMarker(item, index) {
    const { piece, marker } = markers[index];
    const label = t('{name} · placement {number}', { name: catalogLabel(decorations[item.type]), number: index + 1 });
    marker.title = placedButtons[index].title = label;
    marker.setAttribute('aria-label', label);
    placedButtons[index].setAttribute('aria-label', label);
    piece.style.left = `${(item.x + 100) / 2}%`;
    piece.style.top = `${100 - item.depth}%`;
    piece.style.setProperty('--footprint-scale', item.size / 100);
    piece.style.setProperty('--footprint-angle', `${-item.rotation}deg`);
  }

  function renderSelection() {
    for (const [index, { piece, marker }] of markers.entries()) {
      const pressed = index === selectedDecoration;
      piece.toggleAttribute('data-selected', pressed);
      marker.setAttribute('aria-pressed', String(pressed));
      placedButtons[index].setAttribute('aria-pressed', String(pressed));
    }
    const selected = activeHabitat(draft).decorations[selectedDecoration];
    view.highlightDecoration(highlight && selected ? selectedDecoration : null);
    decorControls.hidden = !selected;
    if (!selected) return;
    decorSelected.textContent = catalogLabel(decorations[selected.type]);
    for (const field of decorControls.querySelectorAll('[data-decor-field]')) {
      const key=field.dataset.decorField;
      field.value=selected[key];
      presentRange(decorControls.querySelector(`[data-decor-range="${key}"]`),selected[key],key);
    }
  }

  function render(value) {
    draft = value;
    if (environment !== value.environment) selectEnvironment(value.environment);
    form.elements.namedItem('environment').value = environment;
    const profile = activeHabitat(value);
    if (environment !== 'aquarium') {
      form.elements.namedItem('plant').value = profile.plant;
      renderPlantPictures();
    }
    for (const name of ['preset', ...fields]) form.elements.namedItem(name).value = value[name];
    for (const name of checks) form.elements.namedItem(name).checked = value[name];
    for (const name of ranges) {
      const amount = profile[name] ?? value[name];
      form.elements.namedItem(name).value = amount;
      presentRange(form.querySelector(`[data-aquarium-range="${name}"]`),amount,name);
      rangeSamples[name]();
    }
    for (const [id, input] of Object.entries(counts)) input.value = profile.stock[id];
    renderDecorations();
    filterStock();
    update(true);
  }

  function renderPlantPictures() {
    const plant = form.elements.namedItem('plant').value;
    const ids = plant === 'mixed' ? Object.keys(scenery[environment].plants).slice(0, 3) : [plant];
    document.getElementById('habitat-plant-pictures').replaceChildren(...ids.map((id) => picture('plants', id, 0, environment)));
  }

  function changeHabitat(value, changes) {
    if (environment === 'aquarium') return { ...value, ...changes };
    return { ...value, habitats: { ...value.habitats, [environment]: { ...activeHabitat(value), ...changes } } };
  }

  function read() {
    const value = { ...draft };
    for (const name of fields) value[name] = form.elements.namedItem(name).value;
    for (const name of checks) value[name] = form.elements.namedItem(name).checked;
    for (const name of ranges) {
      if (name !== 'rocks' && name !== 'plants') value[name] = form.elements.namedItem(name).valueAsNumber;
    }
    const stock = Object.fromEntries(Object.keys(species).map((id) => {
      const amount = counts[id].valueAsNumber;
      return [id, Number.isFinite(amount) ? amount : 0];
    }));
    const plant = environment === 'aquarium' ? {} : { plant: form.elements.namedItem('plant').value };
    return changeHabitat(value, { ...plant, stock, plants: form.elements.namedItem('plants').valueAsNumber,
      rocks: form.elements.namedItem('rocks').valueAsNumber });
  }

  function update(updatePreview = false) {
    if (!draft) {
      status.textContent = t(message);
      status.classList.toggle('error', failed);
      return;
    }
    const value = read();
    const count = Object.values(activeHabitat(value).stock).reduce((sum, amount) => sum + amount, 0);
    total.textContent = t('{count} / {limit} animals', { count, limit: STOCK_LIMIT });
    total.classList.toggle('invalid', count > STOCK_LIMIT);
    const timesInvalid = !value.dawn || !value.dusk || value.dawn === value.dusk;
    const stockInvalid = Object.values(counts).some((input) => !input.validity.valid);
    const problem = timesInvalid ? 'Choose different times for sunrise and sunset.'
      : stockInvalid ? 'Enter a whole number within the limit for each species.'
        : count > STOCK_LIMIT ? 'The habitat has reached its animal limit.' : '';
    const signature = JSON.stringify(value);
    dirty = Boolean(problem) || signature !== JSON.stringify(saved);
    saveButton.disabled = saving || !dirty || Boolean(problem);
    discardButton.disabled = saving || !dirty;
    form.elements.namedItem('environment').disabled = Boolean(stockInvalid || count > STOCK_LIMIT);
    status.classList.toggle('error', Boolean(problem) || failed);
    const label = t(problem || message || (dirty ? 'Unsaved aquarium changes.' : ''));
    if (status.textContent !== label) status.textContent = label;
    for (const name of ['bubblePattern', 'bubbleDensity']) form.elements.namedItem(name).disabled = !value.bubbles;
    for (const name of ['feedType', 'portion']) form.elements.namedItem(name).disabled = !value.touch;
    form.elements.namedItem('glowIntensity').disabled = !value.nightBioluminescence;
    form.elements.namedItem('turtleVisits').disabled = !(value.stock.greenTurtle || value.stock.hawksbill);
    if (updatePreview && !problem && lastPreview !== signature) {
      lastPreview = signature;
      previewFeeding.hidden = !value.touch;
      view.configure({ ...value, enabled: true });
    }
  }

  async function save() {
    if (saveButton.disabled || form.inert) return;
    const value = read();
    if (panelLightingFrame !== undefined) sendPanelLighting();
    saving = true;
    failed = false;
    message = 'Saving aquarium settings…';
    update();
    try {
      saved = await api.setAquarium(value);
      message = JSON.stringify(read()) === JSON.stringify(value) ? 'Aquarium settings saved.' : '';
    } catch {
      message = 'Could not save aquarium settings.';
      failed = true;
    } finally {
      saving = false;
      update();
    }
  }

  function queuePreview() {
    if (previewTimer !== undefined) return;
    previewTimer = setTimeout(() => {
      previewTimer = undefined;
      if (view.isUpdating()) queuePreview();
      else update(true);
    }, 160);
  }

  function edited(updatePreview, queue = true) {
    if (!draft) return;
    if (!saving) message = '';
    failed = false;
    if (updatePreview || !queue) {
      clearTimeout(previewTimer);
      previewTimer = undefined;
    }
    update(updatePreview);
    if (!updatePreview && queue) queuePreview();
  }

  function setLightPreview(mode) {
    if (lightPreview === mode) return;
    lightPreview = mode;
    view.setLightPreview(mode);
    for (const button of lightControls) button.setAttribute('aria-pressed', String(button.dataset.aquariumLightPreview === mode));
  }
  for (const button of lightControls) button.addEventListener('click', () => {
    const mode = button.dataset.aquariumLightPreview;
    setLightPreview(mode);
    if (mode === 'auto') stopPanelLighting();
    else sendPanelLighting();
  });

  function lightingControlsVisible() {
    return !document.hidden && !panel.hidden && !settingsPanel.hidden;
  }

  function sendPanelLighting() {
    if (panelLightingFrame !== undefined) cancelAnimationFrame(panelLightingFrame);
    panelLightingFrame = undefined;
    if (!draft || !lightingControlsVisible() || lightPreview === 'auto') return;
    panelLightingRequested = true;
    const nightBrightness = form.elements.namedItem('nightBrightness').valueAsNumber;
    const nightBioluminescence = form.elements.namedItem('nightBioluminescence').checked;
    const glowIntensity = form.elements.namedItem('glowIntensity').valueAsNumber;
    void api.previewAquariumLighting({ mode: lightPreview, nightBrightness, nightBioluminescence, glowIntensity }).catch(() => {});
  }

  function stopPanelLighting() {
    if (panelLightingFrame !== undefined) cancelAnimationFrame(panelLightingFrame);
    panelLightingFrame = undefined;
    if (!panelLightingRequested) return;
    panelLightingRequested = false;
    void api.previewAquariumLighting(null).catch(() => {});
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (event.submitter === saveButton) void save();
  });
  form.addEventListener('input', ({ target }) => {
    const nightControl = nightRanges.includes(target.name) || target.name === 'nightBioluminescence';
    if (nightControl && draft) {
      setLightPreview('night');
      panelLightingFrame ??= requestAnimationFrame(sendPanelLighting);
    }
    if (ranges.includes(target.name)) {
      presentRange(form.querySelector(`[data-aquarium-range="${target.name}"]`),target.value,target.name);
      rangeSamples[target.name]();
    }
    if (target.name === 'feedType' || target.name === 'touch') rangeSamples.portion();
    if (target.name === 'bubbles') rangeSamples.bubbleDensity();
    const key=target.dataset.decorField;
    if (key) editDecoration({ [key]: target.valueAsNumber }, false);
    if (fields.includes(target.name) || checks.includes(target.name) || ranges.includes(target.name)
      || Object.hasOwn(counts,target.name)) edited(target.name === 'brightness' || nightControl);
  });
  form.addEventListener('change', ({ target }) => {
    if (target.name === 'environment') {
      previewControls.cancel();
      const next = { ...read(), environment: target.value };
      message = '';
      failed = highlight = false;
      selectedDecoration = 0;
      view.highlightDecoration(null);
      render(next);
      return;
    }
    if (target.name === 'plant') {
      renderPlantPictures();
      edited(true);
    }
    if (fields.includes(target.name) || checks.includes(target.name) || ranges.includes(target.name)
      || Object.hasOwn(counts,target.name)) edited(true);
    if (Object.hasOwn(counts,target.name)) filterStock();
    const key=target.dataset.decorField;
    if (key) editDecoration({ [key]: target.valueAsNumber });
  });
  stockGroup.addEventListener('change',filterStock);
  stockSearch.addEventListener('input',filterStock);
  stockedOnly.addEventListener('change',filterStock);
  decorKind.addEventListener('change', () => show(decorPicture, decorKind.value, 0, environment));

  function setDecorations(decorations) {
    draft = changeHabitat(draft, { decorations });
    highlight = true;
    renderDecorations();
    edited(true);
  }

  function editDecoration(change, commit = true, index = selectedDecoration) {
    const previous = draft && activeHabitat(draft).decorations[index];
    if (!previous) return false;
    if (Object.entries(change).every(([key, value]) => previous[key] === value)) {
      if (commit) edited(true);
      return false;
    }
    const decorations = [...activeHabitat(draft).decorations];
    const item = { ...previous, ...change };
    decorations[index] = item;
    draft = changeHabitat(draft, { decorations });
    updateMarker(item, index);
    highlight = true;
    renderSelection();
    view.previewDecoration(index, item);
    edited(commit, false);
    return true;
  }

  function selectDecoration(index) {
    if (!draft || !activeHabitat(draft).decorations[index]) return;
    selectedDecoration = index;
    highlight = true;
    renderSelection();
    const { x, depth } = activeHabitat(draft).decorations[index];
    return { x, depth };
  }

  function moveOnMap(clientX, clientY, commit) {
    const box = decorMap.getBoundingClientRect();
    const x = (clientX - box.left) / box.width;
    const y = (clientY - box.top) / box.height;
    editDecoration({
      x: Math.max(-100, Math.min(100, Math.round(x * 200 - 100))),
      depth: Math.max(0, Math.min(100, Math.round((1 - y) * 100))),
    }, commit);
  }

  mapStage.addEventListener('click', (event) => {
    const marker = event.target.closest('button[data-decoration]');
    if (marker) selectDecoration(Number(marker.dataset.decoration));
    else if (!drag) moveOnMap(event.clientX, event.clientY, true);
  });
  placed.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-decoration]');
    if (button) selectDecoration(Number(button.dataset.decoration));
  });
  mapStage.addEventListener('pointerdown', (event) => {
    const marker = event.target.closest('button[data-decoration]');
    if (!marker || !event.isPrimary || event.button !== 0) return;
    selectDecoration(Number(marker.dataset.decoration));
    const box = marker.getBoundingClientRect();
    drag = {
      id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
      offsetX: event.clientX - (box.left + box.width / 2), offsetY: event.clientY - (box.top + box.height / 2),
    };
    marker.setPointerCapture(drag.id);
  });
  mapStage.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 4) return;
    drag.moved = true;
    moveOnMap(event.clientX - drag.offsetX, event.clientY - drag.offsetY, false);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) mapStage.addEventListener(name, (event) => {
    if (event.pointerId !== drag?.id) return;
    if (drag.moved) edited(true);
    drag = undefined;
  });
  decorAdd.addEventListener('click', () => {
    if (form.inert) return;
    const { decorations } = activeHabitat(draft);
    if (decorations.length >= DECORATION_LIMIT) return;
    selectedDecoration=decorations.length;
    const x=(selectedDecoration%2 ? 1 : -1)*Math.ceil(selectedDecoration/2)*18;
    setDecorations([...decorations, { type:decorKind.value, x, depth:50, size:100, rotation:0 }]);
    decorMap.querySelector(`[data-decoration="${selectedDecoration}"]`)?.focus({ preventScroll:true });
  });
  decorRemove.addEventListener('click', () => {
    if (form.inert) return;
    setDecorations(activeHabitat(draft).decorations.filter((_,index)=>index!==selectedDecoration));
    (decorMap.querySelector(`[data-decoration="${selectedDecoration}"]`) ?? decorAdd).focus({ preventScroll:true });
  });
  document.getElementById('aquarium-apply-preset').addEventListener('click', () => {
    const preset = form.elements.namedItem('preset').value;
    const value = read();
    const next = applyAquariumPreset(value, preset);
    message = '';
    failed = false;
    highlight = false;
    selectedDecoration = 0;
    // The preset replaces the aquascape and stock, leaving schedule edits in the draft.
    render({ ...next, dawn: value.dawn, dusk: value.dusk });
  });
  document.getElementById('aquarium-reshape').addEventListener('click', () => {
    draft = changeHabitat(draft, { seed: crypto.getRandomValues(new Uint32Array(1))[0] });
    edited(true);
  });
  discardButton.addEventListener('click', () => {
    stopPanelLighting();
    setLightPreview('auto');
    message = '';
    failed = false;
    highlight = false;
    selectedDecoration = 0;
    render(saved);
  });
  window.addEventListener('beforeunload', (event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = false;
  });

  const previewControls = window.LastraAquariumPreviewControls.mount({
    canvas: previewCanvas,
    view,
    canEdit: () => !form.inert,
    select: selectDecoration,
    move: (index, change) => editDecoration(change, false, index),
    commit: () => edited(true),
  });

  function updateVisibility() {
    const controlsVisible = lightingControlsVisible();
    if (!controlsVisible) {
      stopPanelLighting();
      setLightPreview('auto');
    }
    const visible = controlsVisible && inViewport;
    if (!visible) previewControls.cancel();
    view.setVisible(visible);
  }

  function updateLocation() {
    void api.getFeeds().then((settings) => view.setLocation(settings?.weather)).catch(() => {});
  }

  const observePreview = new IntersectionObserver(([entry]) => {
    inViewport = entry.isIntersecting;
    updateVisibility();
  });
  observePreview.observe(document.getElementById('aquarium-preview-tank'));
  const observePanel = new MutationObserver(updateVisibility);
  for (const section of [panel, settingsPanel]) observePanel.observe(section, { attributeFilter: ['hidden'] });
  document.addEventListener('visibilitychange', updateVisibility);
  panel.addEventListener('settings:open', updateLocation);
  document.addEventListener('lastra-language', localizePage);
  selectEnvironment('aquarium');
  api.getAquarium().then((settings) => {
    saved = settings;
    render(saved);
    form.inert = false;
    if (lightPreview !== 'auto') sendPanelLighting();
  }).catch(() => {
    message = 'Could not load aquarium settings.';
    failed = true;
    update();
  });
}
