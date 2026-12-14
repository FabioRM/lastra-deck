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
  const localPreview = document.getElementById('aquarium-preview');
  const output = document.getElementById('habitat-output');
  const animalTab = document.getElementById('habitat-tab-animals');
  const selectTab = window.LastraSettingsTabs.bind(form.querySelector('[role="tablist"]'));
  let connected;
  function showOutput() {
    output.textContent = connected === undefined ? '' : t(connected ? 'Live on XENEON EDGE' : 'Local preview');
    output.classList.toggle('connected', connected === true);
  }
  const status = document.getElementById('aquarium-settings-status');
  const total = document.getElementById('aquarium-stock-total');
  const saveButton = document.getElementById('aquarium-save');
  const generateButton = document.getElementById('habitat-generate');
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
  const grayScale=document.getElementById('habitat-gray-scale');
  const graySteps=Array.from({length:11},()=>grayScale.appendChild(document.createElement('span')));
  const botanicalRanges = ['botanicalPlants', 'botanicalRocks', 'botanicalObjects'];
  const ranges = [...botanicalRanges, 'rocks', 'plants', 'algaeDensity', 'coralDensity', 'spongeDensity', 'bubbleDensity', 'brightness', ...nightRanges, 'portion','gamma'];
  const rangeSamples = Object.fromEntries(ranges.map((name) => [name,
    botanicalRanges.includes(name) ? () => {} : name==='gamma' ? updateGrayScale : rangeSample(form.elements.namedItem(name), nightRanges.includes(name) ? 'nightSamples' : 'samples')]));
  let weatherLocation;
  function updateGrayScale() {
    const gamma=form.elements.namedItem('gamma').valueAsNumber;
    graySteps.forEach((step,i)=>{
      const linear=(i/(graySteps.length-1))**2.2;
      const corrected=linear**(1/gamma);
      const value=Math.round(255*(corrected<=.0031308?12.92*corrected:1.055*corrected**(1/2.4)-.055));
      step.style.backgroundColor='rgb('+value+' '+value+' '+value+')';
    });
  }
  document.getElementById('aquarium-gamma-reset').addEventListener('click',()=>{
    const input=form.elements.namedItem('gamma');
    input.value='1';
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  const lightControls = [...document.querySelectorAll('[data-aquarium-light-preview]')];
  let lightPreview = 'auto';
  const checks = ['enabled', 'bubbles', 'touch', 'nightBioluminescence', 'smartAnimals', 'ambientOcclusion', 'antialias', 'anisotropicFiltering'];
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
  let panelSignature;
  let highlight = false;
  let saved, draft, lastPreview;
  let dirty = false;
  let saving = false;
  let inViewport = false;
  let message = '';
  let failed = false;
  let selectedDecoration = 0;
  let draftProblem = '';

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
    previewFeeding.textContent = t(aquatic ? 'Feed the aquarium' : environment === 'paludarium' ? 'Feed the paludarium' : 'Attract animals');
    document.getElementById('aquarium-touch-label').textContent = t(aquatic ? 'Feed the aquarium on touch' : environment === 'paludarium' ? 'Feed the paludarium on touch' : 'Attract animals on touch');
    show(decorPicture, decorKind.value, 0, environment);
    for (const label of form.querySelectorAll('[data-aquarium-label]')) label.textContent = catalogLabel(label.dataset.aquariumLabel);
  }

  function localizePage() {
    showOutput();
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
    form.querySelector('[data-feeding-options]').hidden = !aquatic && id !== 'paludarium';
    for (const item of form.querySelectorAll('[data-aquatic]')) item.hidden = !aquatic;
    // Only the humid land habitats have showers.
    const humid = ['vivarium', 'paludarium', 'rainforest'].includes(id);
    for (const item of form.querySelectorAll('[data-rain]')) item.hidden = !humid;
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
    if(name==='gamma') {
      output.value=Number(value).toLocaleString(window.LastraI18n.language,{minimumFractionDigits:2,maximumFractionDigits:2});
      return;
    }
    output.value = value + (name === 'rotation' ? '°' : name === 'portion' || name === 'botanicalObjects' ? '' : '%');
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
    form.elements.namedItem('plantsOnly').checked = profile.plantsOnly;
    form.elements.namedItem('texturesEnabled').checked = profile.texturesEnabled;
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
    const ids = plant !== 'mixed' ? [plant] : environment === 'terrarium' ? ['selaginella','buttonFern','birdsNest']
      : Object.keys(scenery[environment].plants).slice(0, 3);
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
      if (!botanicalRanges.includes(name) && name !== 'rocks' && name !== 'plants') value[name] = form.elements.namedItem(name).valueAsNumber;
    }
    const stock = Object.fromEntries(Object.keys(species).map((id) => {
      const amount = counts[id].valueAsNumber;
      return [id, Number.isFinite(amount) ? amount : 0];
    }));
    const plant = environment === 'aquarium' ? {} : { plant: form.elements.namedItem('plant').value };
    return changeHabitat(value, { ...plant, stock, plantsOnly: form.elements.namedItem('plantsOnly').checked,
      ...Object.fromEntries(botanicalRanges.map(name => [name, form.elements.namedItem(name).valueAsNumber])),
      texturesEnabled: form.elements.namedItem('texturesEnabled').checked,
      plants: form.elements.namedItem('plants').valueAsNumber,
      rocks: form.elements.namedItem('rocks').valueAsNumber });
  }

  function update(updatePreview = false) {
    if (!draft) {
      status.textContent = t(message);
      status.classList.toggle('error', failed);
      return;
    }
    const value = read();
    const botanical = activeHabitat(value).plantsOnly;
    animalTab.hidden = botanical;
    if (botanical && animalTab.getAttribute('aria-selected') === 'true') selectTab(document.getElementById('habitat-tab-scenery'));
    form.querySelector('[data-botanical-options]').hidden = !botanical;
    form.querySelector('[data-stocked-density]').hidden = botanical;
    for (const id of ['aquarium-stock-heading', 'aquarium-feeding-heading']) document.getElementById(id).parentElement.hidden = botanical;
    form.querySelector('[aria-labelledby="aquarium-growth-heading"]').hidden = botanical || environment !== 'aquarium';
    form.elements.namedItem('smartAnimals').disabled = botanical;
    previewFeeding.hidden = botanical || !value.touch;
    showCycleLocation(value.lighting);
    const count = Object.values(activeHabitat(value).stock).reduce((sum, amount) => sum + amount, 0);
    total.textContent = t('{count} / {limit} animals', { count, limit: STOCK_LIMIT });
    total.classList.toggle('invalid', count > STOCK_LIMIT);
    const timesInvalid = !value.dawn || !value.dusk || value.dawn === value.dusk;
    const stockInvalid = Object.values(counts).some((input) => !input.validity.valid);
    const problem = timesInvalid ? 'Choose different times for sunrise and sunset.'
      : stockInvalid ? 'Enter a whole number within the limit for each species.'
        : count > STOCK_LIMIT ? 'The habitat has reached its animal limit.' : '';
    const signature = JSON.stringify(value);
    draftProblem = problem;
    dirty = Boolean(problem) || signature !== JSON.stringify(saved);
    saveButton.disabled = saving || Boolean(problem) || !dirty;
    discardButton.hidden = !dirty;
    discardButton.disabled = saving || !dirty;
    generateButton.disabled = saving;
    if (savedPanel?.matches(':popover-open') && renaming === null) renderSavedHabitats();
    form.elements.namedItem('environment').disabled = Boolean(stockInvalid || count > STOCK_LIMIT);
    status.classList.toggle('error', Boolean(problem) || failed);
    const label = t(problem || message || (dirty ? 'Unsaved changes' : ''));
    if (status.textContent !== label) status.textContent = label;
    for (const name of ['bubblePattern', 'bubbleDensity']) form.elements.namedItem(name).disabled = !value.bubbles;
    for (const name of ['feedType', 'portion']) form.elements.namedItem(name).disabled = !value.touch;
    form.elements.namedItem('glowIntensity').disabled = !value.nightBioluminescence;
    form.elements.namedItem('turtleVisits').disabled = !(value.stock.greenTurtle || value.stock.hawksbill);
    if (updatePreview && !problem && lastPreview !== signature) {
      if (dirty || panelLightingRequested) panelLightingFrame ??= requestAnimationFrame(sendPanelLighting);
      lastPreview = signature;

      view.configure({ ...value, enabled: true });
    }
  }

  async function save() {
    if (saveButton.disabled || form.inert) return;
    const value = read();
    if (panelLightingFrame !== undefined) sendPanelLighting();
    saving = true;
    failed = false;
    message = 'Saving habitat…';
    update();
    try {
      saved = await api.setAquarium(value);
      message = JSON.stringify(read()) === JSON.stringify(value) ? 'Habitat saved.' : '';
    } catch {
      message = 'Could not save the habitat.';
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
    sendPanelLighting();
  });

  function lightingControlsVisible() {
    return !document.hidden && !panel.hidden && !settingsPanel.hidden;
  }

  function sendPanelLighting() {
    if (panelLightingFrame !== undefined) cancelAnimationFrame(panelLightingFrame);
    panelLightingFrame = undefined;
    if (!draft || connected !== true || !lightingControlsVisible() || !form.checkValidity() || total.classList.contains('invalid')) return;
    const settings = read();
    const signature = JSON.stringify([lightPreview, settings]);
    if (signature === panelSignature) return;
    panelSignature = signature;
    panelLightingRequested = true;
    const nightBrightness = form.elements.namedItem('nightBrightness').valueAsNumber;
    const nightBioluminescence = form.elements.namedItem('nightBioluminescence').checked;
    const glowIntensity = form.elements.namedItem('glowIntensity').valueAsNumber;
    void api.previewAquariumLighting({ mode: lightPreview, settings, nightBrightness, nightBioluminescence, glowIntensity }).then(shown => {
      if (!shown && panelSignature === signature) panelSignature = undefined;
    }).catch(() => { if (panelSignature === signature) panelSignature = undefined; });
  }

  function stopPanelLighting() {
    if (panelLightingFrame !== undefined) cancelAnimationFrame(panelLightingFrame);
    panelLightingFrame = undefined;
    if (!panelLightingRequested) return;
    panelLightingRequested = false;
    panelSignature = undefined;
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
      || Object.hasOwn(counts,target.name)) edited(target.name === 'brightness' || target.name==='gamma' || nightControl);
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
    if (target.name === 'texturesEnabled' || target.name === 'plantsOnly') edited(true);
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

  let fitsDecoration;
  function placementFits(items,index,candidate,adding=false) {
    const ratio=previewCanvas.clientWidth && previewCanvas.clientHeight ?
      previewCanvas.clientWidth/previewCanvas.clientHeight : 32/9;
    const settings={...draft,...activeHabitat(draft),quality:form.elements.namedItem('quality').value,
      depth:form.elements.namedItem('depth').value};
    return fitsDecoration(settings,items,index,candidate,ratio,adding);
  }
  function blockedPlacement() {
    renderSelection();
    message='This space is occupied by another decoration.';
    update();
    return false;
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
    if(!placementFits(decorations,index,item)) return blockedPlacement();
    decorations[index] = item;
    draft = changeHabitat(draft, { decorations });
    updateMarker(item, index);
    highlight = true;
    renderSelection();
    view.previewDecoration(index, item);
    edited(commit, false);
    if (!commit) panelLightingFrame ??= requestAnimationFrame(sendPanelLighting);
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
    const index=decorations.length;
    const x=Math.max(-90,Math.min(90,(index%2 ? 1 : -1)*Math.ceil(index/2)*18));
    const item={type:decorKind.value,x,depth:50,size:100,rotation:0};
    const items=[...decorations,item];
    for(let i=0;i<96;i++) {
      const candidate=i===0?item:{...item,x:Math.round(((i*.618034)%1)*194-97),
        depth:Math.round(((i*.414214)%1)*96+2)};
      if(!placementFits(items,index,candidate,true)) continue;
      items[index]=candidate;
      selectedDecoration=index;
      setDecorations(items);
      decorMap.querySelector(`[data-decoration="${index}"]`)?.focus({preventScroll:true});
      return;
    }
    blockedPlacement();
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
  document.getElementById('habitat-regenerate-all').addEventListener('click', () => {
    render(window.LastraAquariumSettings.regenerateHabitats(read(), () => crypto.getRandomValues(new Uint32Array(1))[0]));
  });
  // A new random scenery for the chosen environment; lighting and graphics stay as they are.
  generateButton.addEventListener('click', () => {
    if (form.inert || saving) return;
    const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 0x1_0000_0000;
    previewControls.cancel();
    message = '';
    failed = highlight = false;
    selectedDecoration = 0;
    view.highlightDecoration(null);
    render(window.LastraAquariumSettings.generateScenery(read(), random));
  });
  // Saved habitats: a habitat kept under a name. Loading one puts it in the editor as a draft to save;
  // the deck's quick tools and the tray recall one at once.
  const { applySavedHabitat, matchSavedHabitat, savedName } = window.LastraAquariumSettings;
  const savedPanel = document.getElementById('habitat-saved');
  const savedList = document.getElementById('habitat-saved-list');
  const savedEmpty = document.getElementById('habitat-saved-empty');
  const savedForm = document.getElementById('habitat-saved-form');
  const savedNameInput = document.getElementById('habitat-saved-name');
  const savedStatus = document.getElementById('habitat-saved-status');
  let library = [], renaming = null, libraryBusy = false, libraryMessage = '', libraryFailed = false;
  const ICONS = { load: 'M4 12h11m-4-4 4 4-4 4M15 4h5v16h-5', update: 'M5 3h12l4 4v13H3V3h2Zm2 0v6h9V3M7 20v-7h10v7',
    rename: 'M4 20h4L19 9l-4-4L4 16v4Zm9-13 4 4', remove: 'M4 7h16M9 7V4h6v3m-8 0 1 13h8l1-13' };
  const svgNS = 'http://www.w3.org/2000/svg';
  function iconButton(kind, label, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiet';
    button.title = label;
    button.setAttribute('aria-label', label);
    const icon = document.createElementNS(svgNS, 'svg');
    for (const [name, value] of Object.entries({ class: 'habitat-icon', viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
      'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) icon.setAttribute(name, value);
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', ICONS[kind]);
    icon.append(path);
    button.append(icon);
    button.disabled = libraryBusy || form.inert;
    button.addEventListener('click', action);
    return button;
  }
  function setLibraryStatus(text, error = false) {
    libraryMessage = text;
    libraryFailed = error;
    savedStatus.textContent = t(text);
    savedStatus.classList.toggle('error', error);
  }
  function renderSavedHabitats() {
    if (!savedList) return;
    const shown = draft ? matchSavedHabitat(read(), library)?.id : null;
    const focused = document.activeElement;
    const keepFocus = savedList.contains(focused) && focused.tagName === 'BUTTON'
      ? [focused.closest('li')?.dataset.habitat, focused.getAttribute('aria-label')] : null;
    savedList.replaceChildren(...library.map((entry) => {
      const item = document.createElement('li');
      item.dataset.habitat = entry.id;
      item.toggleAttribute('data-current', entry.id === shown);
      const label = document.createElement('span');
      label.className = 'habitat-saved-label';
      if (renaming === entry.id) {
        const input = document.createElement('input');
        Object.assign(input, { value: entry.name, maxLength: 48, autocomplete: 'off' });
        input.setAttribute('aria-label', t('New name for “{name}”', { name: entry.name }));
        input.addEventListener('keydown', (event) => {
          if (event.key === 'Enter') { event.preventDefault(); void renameHabitat(entry, input.value); }
          if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); renaming = null; renderSavedHabitats(); }
        });
        input.addEventListener('blur', () => { if (renaming === entry.id) void renameHabitat(entry, input.value); });
        label.append(input);
        queueMicrotask(() => { if (input.isConnected) { input.focus(); input.select(); } });
      } else {
        const name = document.createElement('strong');
        name.textContent = entry.name;
        label.append(name);
      }
      const place = document.createElement('span');
      const kind = t(ENVIRONMENTS[entry.environment]);
      place.textContent = entry.id === shown ? t('{environment} · in the editor', { environment: kind }) : kind;
      label.append(place);
      const actions = document.createElement('span');
      actions.className = 'habitat-saved-actions';
      actions.append(
        iconButton('load', t('Load “{name}”', { name: entry.name }), () => loadHabitat(entry)),
        iconButton('update', t('Replace “{name}” with the habitat being edited', { name: entry.name }), () => void storeHabitat(entry.name, true)),
        iconButton('rename', t('Rename “{name}”', { name: entry.name }), () => { renaming = entry.id; renderSavedHabitats(); }),
        iconButton('remove', t('Delete “{name}”', { name: entry.name }), () => void deleteHabitat(entry)));
      item.append(label, actions);
      return item;
    }));
    savedEmpty.hidden = library.length > 0;
    savedNameInput.placeholder = environment ? t(ENVIRONMENTS[environment]) : '';
    for (const control of savedForm.elements) control.disabled = libraryBusy || form.inert;
    if (keepFocus) {
      const row = [...savedList.children].find((item) => item.dataset.habitat === keepFocus[0]);
      [...(row?.querySelectorAll('button') ?? [])].find((button) => button.getAttribute('aria-label') === keepFocus[1])?.focus();
    }
  }
  function loadHabitat(entry) {
    if (form.inert || saving) return;
    previewControls.cancel();
    message = '';
    failed = highlight = false;
    selectedDecoration = 0;
    view.highlightDecoration(null);
    render(applySavedHabitat(read(), entry));
    setLibraryStatus(dirty ? 'Loaded. Save to show it on the deck.' : 'This habitat is already shown.');
  }
  async function storeHabitat(name, replace = false) {
    const label = savedName(name);
    if (libraryBusy || form.inert || !draft) return;
    if (!label) { setLibraryStatus('Enter a name for the habitat.', true); return; }
    if (draftProblem) { setLibraryStatus(draftProblem, true); return; }
    const existing = library.find((entry) => entry.name.toLocaleLowerCase() === label.toLocaleLowerCase());
    const question = replace ? 'Replace “{name}” with the habitat being edited?' : 'A saved habitat is already called “{name}”. Replace it?';
    if (existing && !window.confirm(t(question, { name: existing.name }))) return;
    const value = read();
    libraryBusy = true;
    setLibraryStatus('Saving habitat…');
    renderSavedHabitats();
    try {
      // Saving under a name also makes it the habitat shown on the deck.
      if (dirty) {
        if (panelLightingFrame !== undefined) sendPanelLighting();
        saved = await api.setAquarium(value);
      }
      const result = await api.saveHabitat(label, value);
      library = result.saved ?? library;
      if (!result.ok) setLibraryStatus(result.message, true);
      else {
        savedNameInput.value = '';
        setLibraryStatus(existing ? 'Saved habitat replaced.' : 'Habitat saved under its name.');
      }
    } catch (error) {
      setLibraryStatus(error?.message || 'Could not save the habitat.', true);
    } finally {
      libraryBusy = false;
      update();
    }
  }
  async function renameHabitat(entry, name) {
    if (libraryBusy) return;
    const label = savedName(name);
    if (!label || label === entry.name) { renaming = null; renderSavedHabitats(); return; }
    libraryBusy = true;
    try {
      const result = await api.renameHabitat(entry.id, label);
      library = result.saved ?? library;
      if (!result.ok) setLibraryStatus(result.message, true);
      else {
        renaming = null;
        setLibraryStatus('Saved habitat renamed.');
      }
    } catch (error) {
      setLibraryStatus(error?.message || 'Could not rename the saved habitat.', true);
    } finally {
      libraryBusy = false;
      renderSavedHabitats();
    }
  }
  async function deleteHabitat(entry) {
    if (libraryBusy || !window.confirm(t('Delete the saved habitat “{name}”?', { name: entry.name }))) return;
    libraryBusy = true;
    try {
      const result = await api.deleteHabitat(entry.id);
      library = result.saved ?? library;
      setLibraryStatus(result.ok ? 'Saved habitat deleted.' : result.message, !result.ok);
    } catch (error) {
      setLibraryStatus(error?.message || 'Could not delete the saved habitat.', true);
    } finally {
      libraryBusy = false;
      renderSavedHabitats();
    }
  }
  savedForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void storeHabitat(savedNameInput.value);
  });
  savedNameInput.addEventListener('input', () => { if (libraryFailed) setLibraryStatus(''); });
  savedPanel.addEventListener('toggle', (event) => {
    if (event.newState !== 'open') { renaming = null; return; }
    setLibraryStatus('');
    renderSavedHabitats();
  });
  panel.addEventListener('settings:reveal', (event) => {
    if (savedPanel.contains(event.target) && !savedPanel.matches(':popover-open')) savedPanel.showPopover();
  });
  api.onSavedHabitats?.(() => {
    void api.getSavedHabitats().then((list) => { library = list; renderSavedHabitats(); }).catch(() => {});
  });
  // Recalled from the deck or the tray: follow it unless there are edits to keep.
  api.onAquariumChanged?.((value) => {
    if (!draft || saving) return;
    const keep = dirty;
    saved = value;
    if (!keep) render(saved);
    else update();
  });
  document.addEventListener('lastra-language', () => {
    savedStatus.textContent = t(libraryMessage);
    renderSavedHabitats();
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
    if (connected && controlsVisible && (dirty || lightPreview !== 'auto') && !panelSignature) sendPanelLighting();
    if (!controlsVisible) {
      stopPanelLighting();
      setLightPreview('auto');
    }
    const visible = connected === false && controlsVisible && inViewport;
    if (!visible) previewControls.cancel();
    view.setVisible(visible);
  }

  function showCycleLocation(mode) {
    const help=document.getElementById('aquarium-light-help');
    if(mode==='schedule') help.textContent=t('The habitat follows the local sunrise and sunset times below.');
    else if(Number.isFinite(weatherLocation?.latitude) && Number.isFinite(weatherLocation?.longitude)) {
      const place=weatherLocation.place || [weatherLocation.latitude,weatherLocation.longitude].map(v=>v.toFixed(2)).join(', ');
      help.textContent=t('Seasonal solar cycle for {place}.',{place});
    } else help.textContent=t('Set a location in Feeds → Weather for seasonal daylight. Until then the times below apply.');
  }
  function updateLocation() {
    void api.getFeeds().then(settings=>{
      weatherLocation=settings?.weather;
      view.setLocation(weatherLocation);
      showCycleLocation(form.elements.namedItem('lighting').value);
    }).catch(() => {});
  }

  function setConnected(value) {
    connected = value;
    localPreview.hidden = value;
    showOutput();
    if (!value) stopPanelLighting();
    updateVisibility();
  }
  let connectionEventReceived = false;
  api.onPanelConnected(value => {
    connectionEventReceived = true;
    setConnected(value);
  });
  api.panelConnected().then(value => {
    if (!connectionEventReceived) setConnected(value);
  }).catch(() => {});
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
  Promise.all([api.getAquarium(),import('./decoration-collisions.mjs'),api.getSavedHabitats?.().catch(() => []) ?? []]).then(([settings,collisions,list]) => {
    fitsDecoration=collisions.decorationPlacementGuard();
    library = Array.isArray(list) ? list : [];
    saved = settings;
    render(saved);
    form.inert = false;
    if (lightPreview !== 'auto') sendPanelLighting();
  }).catch(() => {
    message = 'Could not load habitat settings.';
    failed = true;
    update();
  });
}
