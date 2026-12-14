'use strict';

{
  const api = window.lastraEditor;
  const { t } = window.LastraI18n;
  const { SPECIES, HABITATS, NAME_LIMIT } = window.LastraPet;
  const byId = (id) => document.getElementById(id);
  const form = byId('pet-preferences');
  const { petName, motion, textures, glow, antialias, occlusion, shadows, reflections } = form.elements;
  const species = { get value() { return form.elements.species?.value ?? ''; } };
  const habitat = { get value() { return form.elements.habitat?.value ?? ''; } };
  const characterPreview = byId('pet-character-preview');
  const habitatPreview = byId('pet-habitat-preview');
  const status = byId('pet-settings-status');
  const characterStories = {
    fox: 'One foggy night, a lantern guided {name} home through the woods. Ever since, this little fox has kept a light burning for anyone who loses the trail.',
    rabbit: '{name} once planted a seed in a patch of moonlight. By morning it had flowered, and now this rabbit checks the garden every night for new blooms.',
    cat: 'A loose keycap was the first treasure {name} found under a workbench. Now this cat collects tiny objects and naps beside the best finds.',
    panda: '{name} learned to tell which berries were ripe by how easily they fell. On windy days, this red panda waits under the branches with a leaf for a basket.',
    axolotl: '{name} grew up in a pool where bubbles escaped through the rocks. After discovering that each crack made a different sound, this axolotl started playing little tunes.',
    penguin: 'On the first trip down an icy slope, {name} slid straight into a snowbank. This penguin still takes that route whenever there is fresh snow.',
    robodog: '{name} was built to fetch tools in a workshop. After closing time, someone threw a ball, and the little robot has been waiting by the door for another game ever since.',
    drone: '{name} used to carry weather readings between rooftops. One rainy evening, a mechanic offered a dry charging spot. These days, the little drone drops by just to say hello.',
    rover: '{name} was built to chart tunnels too narrow for the survey crew. On the last expedition, this little robot returned with a map and a collection of interesting stones.',
  };
  const habitatStories = {
    grove: 'Travelers once hung lanterns beside the forest path so the next person could find the way. After the last traveler left, fireflies took over the evening rounds.',
    moon: 'The first gardeners planted trees around crystals that had fallen from the sky. Now the branches bloom by moonlight, and petals drift across the paths long after midnight.',
    tide: 'The cove was once a resting place for fishing boats. Over the years, coral grew around the old moorings, and the smallest sea creatures found a home in the tide pools.',
    aurora: 'The first climbers marked their route with ice crystals. On clear nights, the aurora still lights them up, tracing the old path across the snow.',
    oasis: 'Caravans used to gather beneath the stone arch to fill their water jars. Someone planted a date seed beside the spring, and today palms shade the place where the travelers rested.',
    orbit: 'When the station crew moved on, they left a telescope and a working beacon behind. Passing pilots still use its signal to find their way through the dark.',
    neon: 'The shops closed years ago, but someone keeps the neon signs lit. On rainy nights, their reflections lead back to a terminal where neighbors once left messages for each other.',
    cyber: 'An old reactor was built to keep seedlings warm through long winters. When vines reached the roof, the caretakers left the glass panels open so the garden could keep growing.',
    workshop: 'Two clockmakers kept spare gears on a shelf for anyone who needed a repair. Long after they retired, the workshop clock still ticks whenever someone turns the brass dial.',
    canopy: 'Kite makers tied wind chimes to the highest boughs to tell when a gust was coming. The kites are gone now, but the chimes still ring across the clouds.',
    archive: 'The librarian used to mark each newly discovered star in an open atlas. The shelves grew around that book, and visitors still leave a lamp burning for the next reader.',
  };
  let preferences;
  let petMessage = '';
  const speciesOptions = byId('pet-species-options');
  const habitatOptions = byId('pet-habitat-options');
  const showButton = byId('pet-show');
  const showStatus = byId('pet-show-status');

  function optionCard(name, id, label, image) {
    const card = document.createElement('label');
    card.className = 'pet-option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = id;
    const picture = document.createElement('img');
    picture.src = image;
    picture.alt = '';
    picture.loading = 'lazy';
    picture.width = 192;
    picture.height = 104;
    const caption = document.createElement('span');
    caption.textContent = label;
    card.append(input, picture, caption);
    return card;
  }

  function renderOptions() {
    const currentSpecies = species.value;
    const currentHabitat = habitat.value;
    speciesOptions.replaceChildren(...Object.entries(SPECIES).map(([id, pet]) =>
      optionCard('species', id, t(pet.label), `pet-artwork/characters/${id}.webp`)));
    habitatOptions.replaceChildren(...Object.entries(HABITATS).map(([id, label]) =>
      optionCard('habitat', id, t(label), `pet-artwork/habitats/${id}.webp`)));
    form.elements.species.value = currentSpecies || preferences?.species || window.LastraPet.DEFAULTS.species;
    form.elements.habitat.value = currentHabitat || preferences?.habitat || window.LastraPet.DEFAULTS.habitat;
  }

  function renderPreview(figure, source, alt, story) {
    const image = figure.querySelector('img');
    const caption = figure.querySelector('figcaption');
    image.alt = alt;
    if (image.getAttribute('src') !== source) image.src = source;
    if (caption.textContent !== story) caption.textContent = story;
  }

  function renderPreviews() {
    const id = form.elements.species.value || window.LastraPet.DEFAULTS.species;
    const place = form.elements.habitat.value || window.LastraPet.DEFAULTS.habitat;
    const pet = SPECIES[id];
    const name = petName.value.trim() || pet.name;
    petName.placeholder = pet.name;
    renderPreview(characterPreview, `pet-artwork/characters/${id}.webp`,
      t('Portrait of {name}', { name }), t(characterStories[id], { name }));
    renderPreview(habitatPreview, `pet-artwork/habitats/${place}.webp`,
      t('View of {habitat}', { habitat: t(HABITATS[place]) }), t(habitatStories[place]));
  }

  function renderPreferences() {
    if (preferences) {
      form.elements.species.value = preferences.species;
      form.elements.habitat.value = preferences.habitat;
      petName.value = preferences.name;
      motion.checked = preferences.motion;
      textures.checked = preferences.textures;
      glow.checked = preferences.glow !== false;
      antialias.checked = preferences.antialias !== false;
      occlusion.checked = preferences.occlusion !== false;
      shadows.checked = preferences.shadows !== false;
      reflections.checked = preferences.reflections !== false;
    }
    renderPreviews();
    status.textContent = t(petMessage);
  }

  petName.maxLength = NAME_LIMIT;
  renderOptions();
  renderPreviews();
  api.getDeckPet().then((settings) => {
    preferences = settings;
    renderPreferences();
    form.inert = false;
  }).catch(() => {
    petMessage = 'Could not load pet settings.';
    status.classList.add('error');
    renderPreferences();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (document.activeElement === petName) petName.blur();
  });
  form.addEventListener('change', async ({ target }) => {
    if (form.inert) return;
    renderPreviews();
    const focused = document.activeElement === target;
    form.inert = true;
    petMessage = status.textContent = '';
    try {
      preferences = await api.setDeckPet({ species: form.elements.species.value, habitat: form.elements.habitat.value,
        name: petName.value, motion: motion.checked, textures: textures.checked, glow: glow.checked,
        antialias: antialias.checked, occlusion: occlusion.checked, shadows: shadows.checked, reflections: reflections.checked });
      petMessage = 'Pet settings saved.';
      status.classList.remove('error');
      document.dispatchEvent(new Event('lastra-pet-settings'));
    } catch {
      petMessage = 'Could not save pet settings.';
      status.classList.add('error');
    } finally {
      renderPreferences();
      form.inert = false;
      if (focused && document.activeElement === document.body) target.focus({ preventScroll: true });
    }
  });

  showButton.addEventListener('click', async () => {
    showButton.disabled = true;
    showStatus.classList.remove('error');
    showStatus.textContent = '';
    try {
      const result = await api.showDeckView('pet');
      showStatus.textContent = t(result.ok ? 'Your pet is on the deck.' : result.message);
      showStatus.classList.toggle('error', !result.ok);
    } catch {
      showStatus.textContent = t('Could not show the pet on the deck.');
      showStatus.classList.add('error');
    } finally {
      showButton.disabled = false;
    }
  });

  document.addEventListener('lastra-language', () => {
    renderOptions();
    renderPreviews();
    status.textContent = t(petMessage);
  });
}
