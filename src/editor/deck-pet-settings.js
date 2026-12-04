'use strict';

{
  const api = window.lastraEditor;
  const { t } = window.LastraI18n;
  const { SPECIES, HABITATS, NAME_LIMIT } = window.LastraPet;
  const byId = (id) => document.getElementById(id);
  const form = byId('pet-preferences');
  const { habitat, species, petName, motion, textures } = form.elements;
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

  function renderOptions() {
    for (const [select, entries] of [[species, Object.entries(SPECIES).map(([id, pet]) => [id, pet.label])],
      [habitat, Object.entries(HABITATS)]]) {
      const current = select.value;
      select.replaceChildren(...entries.map(([id, label]) => new Option(t(label), id)));
      if (current) select.value = current;
    }
  }

  function renderPreview(figure, source, alt, story) {
    const image = figure.querySelector('img');
    const caption = figure.querySelector('figcaption');
    image.alt = alt;
    if (image.getAttribute('src') !== source) image.src = source;
    if (caption.textContent !== story) caption.textContent = story;
  }

  function renderPreviews() {
    const pet = SPECIES[species.value];
    const name = petName.value.trim() || pet.name;
    petName.placeholder = pet.name;
    renderPreview(characterPreview, `pet-artwork/characters/${species.value}.webp`,
      t('Portrait of {name}', { name }), t(characterStories[species.value], { name }));
    renderPreview(habitatPreview, `pet-artwork/habitats/${habitat.value}.webp`,
      t('View of {habitat}', { habitat: t(HABITATS[habitat.value]) }), t(habitatStories[habitat.value]));
  }

  function renderPreferences() {
    if (preferences) {
      species.value = preferences.species;
      habitat.value = preferences.habitat;
      petName.value = preferences.name;
      motion.checked = preferences.motion;
      textures.checked = preferences.textures;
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
      preferences = await api.setDeckPet({ species: species.value, habitat: habitat.value, name: petName.value, motion: motion.checked, textures: textures.checked });
      petMessage = 'Pet settings saved.';
      status.classList.remove('error');
    } catch {
      petMessage = 'Could not save pet settings.';
      status.classList.add('error');
    } finally {
      renderPreferences();
      form.inert = false;
      if (focused && document.activeElement === document.body) target.focus({ preventScroll: true });
    }
  });

  document.addEventListener('lastra-language', () => {
    renderOptions();
    renderPreviews();
    status.textContent = t(petMessage);
  });
}
