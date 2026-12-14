'use strict';

{
  const fauna = typeof module === 'object' ? require('./habitat-fauna') : window.LastraHabitatFauna;
  const scenery = typeof module === 'object' ? require('./habitat-scenery') : window.LastraHabitatScenery;
  const ENVIRONMENTS = { aquarium: 'Aquarium', terrarium: 'Terrarium', vivarium: 'Vivarium',
    paludarium: 'Paludarium', alien: 'Alien planet', rainforest: 'Rainforest' };
  const SPECIES = {
    clown: { label: 'Clownfish', group: 'fish', max: 6 },
    tang: { label: 'Blue tang', group: 'fish', max: 5 },
    anthias: { label: 'Lyretail anthias', group: 'fish', max: 16 },
    cardinal: { label: 'Banggai cardinalfish', group: 'fish', max: 8 },
    sardine: { label: 'Pacific sardine', group: 'fish', max: 18 },
    rockfish: { label: 'Kelp rockfish', group: 'fish', max: 6 },
    ray: { label: 'Blue-spotted ray', group: 'fish', max: 3 },
    tetra: { label: 'Neon tetra', group: 'fish', max: 18 },
    discus: { label: 'Red discus', group: 'fish', max: 6 },
    cory: { label: 'Bronze cory', group: 'fish', max: 8 },
    blackClown: { label: 'Black ocellaris', group: 'fish', max: 5 },
    yellowTang: { label: 'Yellow tang', group: 'fish', max: 5 },
    regal: { label: 'Regal angelfish', group: 'fish', max: 4 },
    mandarin: { label: 'Mandarin dragonet', group: 'fish', max: 5 },
    // Keeps watch at the mouth of a pistol shrimp's burrow and shares it.
    goby: { label: 'Yellow watchman goby', group: 'fish', max: 4 },
    gramma: { label: 'Royal gramma', group: 'fish', max: 6 },
    flame: { label: 'Flame angelfish', group: 'fish', max: 4 },
    butterfly: { label: 'Copperband butterflyfish', group: 'fish', max: 5 },
    moorish: { label: 'Moorish idol', group: 'fish', max: 4 },
    guppy: { label: 'Fancy guppy', group: 'fish', max: 12 },
    betta: { label: 'Betta', group: 'fish', max: 3 },
    rummy: { label: 'Rummy-nose tetra', group: 'fish', max: 18 },
    goldfish: { label: 'Fantail goldfish', group: 'fish', max: 7 },
    angel: { label: 'Freshwater angelfish', group: 'fish', max: 6 },
    koi: { label: 'Kohaku koi', group: 'fish', max: 6 },
    cleaner: { label: 'Cleaner shrimp', group: 'crustaceans', max: 5 },
    cherry: { label: 'Cherry shrimp', group: 'crustaceans', max: 7 },
    hermit: { label: 'Hermit crab', group: 'crustaceans', max: 4 },
    kelpCrab: { label: 'Kelp crab', group: 'crustaceans', max: 4 },
    pistol: { label: 'Pistol shrimp', group: 'crustaceans', max: 5 },
    blueShrimp: { label: 'Blue velvet shrimp', group: 'crustaceans', max: 7 },
    porcelain: { label: 'Porcelain crab', group: 'crustaceans', max: 4 },
    emerald: { label: 'Emerald crab', group: 'crustaceans', max: 5 },
    lobster: { label: 'Reef lobster', group: 'crustaceans', max: 3 },
    crayfish: { label: 'Electric blue crayfish', group: 'crustaceans', max: 4 },
    pomPom: { label: 'Pom-pom crab', group: 'crustaceans', max: 4 },
    star: { label: 'Sea star', group: 'invertebrates', max: 5 },
    urchin: { label: 'Purple sea urchin', group: 'invertebrates', max: 4 },
    jelly: { label: 'Moon jelly', group: 'invertebrates', max: 5 },
    nerite: { label: 'Nerite snail', group: 'molluscs', max: 5 },
    turbo: { label: 'Turbo snail', group: 'molluscs', max: 5 },
    conch: { label: 'Fighting conch', group: 'molluscs', max: 4 },
    cowrie: { label: 'Tiger cowrie', group: 'molluscs', max: 4 },
    nudibranch: { label: 'Blue nudibranch', group: 'molluscs', max: 6 },
    clam: { label: 'Giant clam', group: 'molluscs', max: 4 },
    scallop: { label: 'Flame scallop', group: 'molluscs', max: 4 },
    octopus: { label: 'Reef octopus', group: 'molluscs', max: 2 },
    cuttlefish: { label: 'Common cuttlefish', group: 'molluscs', max: 3 },
    mussel: { label: 'Blue mussel', group: 'molluscs', max: 9 },
    oyster: { label: 'Rock oyster', group: 'molluscs', max: 7 },
    greenTurtle: { label: 'Green sea turtle', group: 'reptiles', max: 2 },
    hawksbill: { label: 'Hawksbill sea turtle', group: 'reptiles', max: 2 },
    cucumber: { label: 'Sea cucumber', group: 'invertebrates', max: 5 },
    featherStar: { label: 'Feather star', group: 'invertebrates', max: 4 },
  };

  const DECORATIONS = {
    arch: 'Limestone arch', wreck: 'Sunken boat', ruins: 'Stone ruins', driftwood: 'Branching driftwood',
    vent: 'Bubble vent', sponge: 'Barrel sponges', boulders: 'Basalt pillars', jar: 'Ceramic shelter',
    kelpPatch: 'Kelp cluster', redAlgae: 'Red algae cluster', tubeSponges: 'Tube sponge colony',
    fanSponge: 'Fan sponge colony', musselBed: 'Mussel bed', coralThicket: 'Coral thicket', anemone: 'Sea anemone',
  };
  const DECORATION_LIMIT = 48;
  const PRESETS = {
    reef: { label: 'Coral reef', layout: 'lagoon', substrate: 'aragonite', growth: 'corals', water: 'clear',
      algae: 'mixed', algaeDensity: 57, coralDensity: 83, spongeDensity: 39,
      decorations: [{ type: 'anemone', x: -28, depth: 62, size: 115 }, { type: 'anemone', x: 34, depth: 58, size: 100 }],
      stock: { clown: 4, tang: 3, anthias: 11, cardinal: 4, cleaner: 2, hermit: 2, star: 3, urchin: 2, greenTurtle: 1, mussel: 3 } },
    forest: { label: 'Kelp forest', layout: 'canyon', substrate: 'basalt', growth: 'kelp', water: 'coastal',
      algae: 'kelp', algaeDensity: 70, coralDensity: 9, spongeDensity: 25,
      stock: { sardine: 14, rockfish: 4, kelpCrab: 3, ray: 1, star: 3, urchin: 2, jelly: 3, mussel: 5, oyster: 2 } },
    river: { label: 'Flooded forest', layout: 'roots', substrate: 'gravel', growth: 'riverPlants', water: 'tannin',
      algae: 'green', algaeDensity: 25, coralDensity: 0, spongeDensity: 0,
      stock: { tetra: 15, discus: 4, cory: 5, cherry: 5, nerite: 3 } },
    atoll: { label: 'Turquoise atoll', layout: 'shelf', substrate: 'pink', growth: 'coralGarden', water: 'lagoon',
      algae: 'mixed', algaeDensity: 64, coralDensity: 94, spongeDensity: 53,
      decorations: [{ type: 'arch', x: 30, depth: 65, size: 122 }, { type: 'anemone', x: -36, depth: 60, size: 115 },
        { type: 'anemone', x: 8, depth: 55, size: 100 }],
      stock: { blackClown: 4, yellowTang: 3, regal: 3, mandarin: 3, gramma: 5, butterfly: 4, porcelain: 2,
        pistol: 2, goby: 2, pomPom: 2, clam: 2, conch: 2, turbo: 2, nudibranch: 3, featherStar: 2, hawksbill: 1, oyster: 4 } },
    wreck: { label: 'Sunken wreck', layout: 'canyon', substrate: 'basalt', growth: 'meadow', water: 'coastal',
      algae: 'red', algaeDensity: 62, coralDensity: 33, spongeDensity: 48,
      decorations: [{ type: 'wreck', x: -12, depth: 63, size: 155, rotation: 16 }, { type: 'vent', x: 57, depth: 54 }],
      stock: { sardine: 15, ray: 2, flame: 3, moorish: 3, lobster: 2, emerald: 3, octopus: 1, cuttlefish: 2,
        cowrie: 2, scallop: 3, cucumber: 2, jelly: 2, mussel: 5, greenTurtle: 1 } },
    riverbank: { label: 'Planted riverbank', layout: 'bank', substrate: 'silt', growth: 'plantedGarden', water: 'clear',
      algae: 'green', algaeDensity: 34, coralDensity: 0, spongeDensity: 0,
      decorations: [{ type: 'driftwood', x: -54, depth: 59, size: 135 }, { type: 'jar', x: 40, depth: 33, rotation: -19 }],
      stock: { rummy: 12, guppy: 8, betta: 2, angel: 4, cory: 5, blueShrimp: 4, crayfish: 2, nerite: 3 } },
    pond: { label: 'Koi garden', layout: 'open', substrate: 'pink', growth: 'meadow', water: 'lagoon',
      algae: 'green', algaeDensity: 28, coralDensity: 0, spongeDensity: 0,
      decorations: [{ type: 'ruins', x: 49, depth: 71 }, { type: 'boulders', x: -60, depth: 53 }],
      stock: { koi: 5, goldfish: 7, guppy: 7, cherry: 5, blueShrimp: 5, nerite: 3 } },
  };
  const CHOICES = {
    layout: { lagoon: 'Reef islands', canyon: 'Rock canyon', roots: 'Driftwood roots', open: 'Open water',
      shelf: 'Reef terraces', bank: 'Asymmetric riverbank' },
    substrate: { aragonite: 'Pale sand', basalt: 'Volcanic sand', gravel: 'River gravel', pink: 'Pink coral sand', silt: 'Dark planted soil' },
    growth: { corals: 'Corals and anemones', kelp: 'Giant kelp', riverPlants: 'River plants', sparse: 'Sparse vegetation',
      coralGarden: 'Dense coral garden', meadow: 'Seagrass meadow', plantedGarden: 'Broad-leaf garden',
      mixedPlants: 'Mixed underwater plants', eelgrass: 'Eelgrass beds', stemGarden: 'Layered stem plants' },
    algae: { mixed: 'Mixed seaweeds', kelp: 'Kelp ribbons', red: 'Red algae', green: 'Sea lettuce and green algae' },
    coralStyle: { mixed: 'Mixed coral colonies', branching: 'Branching corals', plates: 'Plate and brain corals', soft: 'Sea fans and soft corals' },
    spongeStyle: { mixed: 'Mixed sponge colonies', tube: 'Tube sponges', barrel: 'Barrel sponges', fan: 'Fan sponges' },
    rockStyle: { mixed: 'Mixed rock formations', coastal: 'Coastal boulders', limestone: 'Eroded limestone',
      basalt: 'Fractured basalt', slate: 'Layered slate' },
    bubblePattern: { mixed: 'Natural bubbles and vents', scattered: 'Scattered bubbles', columns: 'Bubble columns', vents: 'Only placed vents' },
    turtleVisits: { occasional: 'Occasional passes', frequent: 'Frequent passes', resident: 'Always in the tank' },
    water: { clear: 'Ocean blue', coastal: 'Coastal green', tannin: 'Amber blackwater', lagoon: 'Turquoise shallows', abyss: 'Deep indigo' },
    tank: { panorama: 'Open panorama', rimless: 'Rimless glass', cabinet: 'Dark frame' },
    depth: { shallow: 'Shallow tank', standard: 'Standard depth', deep: 'Deep tank' },
    current: { calm: 'Still water', gentle: 'Gentle current', strong: 'Strong current' },
    lightTone: { neutral: 'Natural daylight', warm: 'Golden light', blue: 'Blue reef light' },
    // Vivid: neon bioluminescence on plants, rock and animals, as in the aquarium. Realistic: only living lights glow,
    // they light what is around them, and night vision turns blue and colourless away from them.
    lightStyle: { vivid: 'Vivid glow', realistic: 'Realistic light' },
    feedType: { flakes: 'Floating flakes', pellets: 'Slow-sinking pellets', wafers: 'Bottom wafers' },
    lighting: { solar: 'Follow the sun', schedule: 'Local schedule' },
    // Showers in the humid land habitats: misting in the vivarium, rain over the paludarium and the rainforest.
    rain: { off: 'No rain', occasional: 'Occasional showers', frequent: 'Frequent showers' },
    motion: { natural: 'Natural movement', gentle: 'Gentle movement', still: 'Still scene' },
    shadows: { off: 'Off', static: 'Fixed scenery', dynamic: 'Scenery and animals' },
    quality: { eco: 'Economy', balanced: 'Balanced', high: 'High detail' },
  };
  const STOCK_LIMIT = 68;
  const NEW_INHABITANTS = ['mussel','oyster','greenTurtle','hawksbill','goby'];
  const validTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  const choose = (values, value, fallback) => typeof value === 'string' && Object.hasOwn(values, value) ? value : fallback;
  const stockCount = (value, max) => Number.isInteger(value) ? Math.min(max, Math.max(0, value)) : 0;
  const bounded = (value, min, max, fallback) => Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value))) : fallback;

  function normalizeDecorations(input, catalog = DECORATIONS) {
    if (!Array.isArray(input)) return [];
    return input.slice(0, DECORATION_LIMIT).flatMap((item) => {
      if (!item || typeof item.type !== 'string' || !Object.hasOwn(catalog, item.type)) return [];
      return [{ type: item.type, x: bounded(item.x, -100, 100, 0), depth: bounded(item.depth, 0, 100, 50),
        size: bounded(item.size, 45, 200, 100), rotation: bounded(item.rotation, -180, 180, 0) }];
    });
  }

  function botanicalSettings(value, environment) {
    const mossTank = environment === 'terrarium';
    return {
      plantsOnly: typeof value.plantsOnly === 'boolean' ? value.plantsOnly : mossTank,
      botanicalPlants: bounded(value.botanicalPlants, 0, 400, mossTank ? 220 : 160),
      botanicalRocks: bounded(value.botanicalRocks, 0, 400, mossTank ? 0 : 90),
      botanicalObjects: bounded(value.botanicalObjects, 0, 64, mossTank ? 0 : 12),
    };
  }

  function normalizeHabitat(environment, input = {}) {
    const value = input && typeof input === 'object' ? input : {};
    const catalog = scenery[environment];
    const defaults = fauna.STOCK[environment];
    let counts = value.stock && typeof value.stock === 'object' && !Array.isArray(value.stock) ? value.stock : defaults;
    if (environment === 'paludarium' && !Object.hasOwn(value, 'plantsOnly') &&
        Object.keys(fauna.SPECIES.paludarium).every(id =>
          (counts[id] ?? 0) === (id === 'amano' || id === 'beeShrimp' ? 0 : defaults[id] ?? 0))) counts = defaults;
    let remaining = STOCK_LIMIT;
    const stock = {};
    for (const [id, species] of Object.entries(fauna.SPECIES[environment])) {
      stock[id] = Math.min(remaining, stockCount(counts[id], species.max));
      remaining -= stock[id];
    }
    let decorations=normalizeDecorations(value.decorations ?? (environment==='terrarium' ? [] : catalog.defaultDecorations), catalog.decorations);
    if (environment==='terrarium' && !Object.hasOwn(value,'plantsOnly') &&
        JSON.stringify(decorations)===JSON.stringify(normalizeDecorations(catalog.defaultDecorations,catalog.decorations))) decorations=[];
    return {
      ...botanicalSettings(value, environment),
      plant: choose(catalog.plants, value.plant, 'mixed'),
      texturesEnabled: value.texturesEnabled !== false,
      plants: bounded(value.plants, 0, 100, 67), rocks: bounded(value.rocks, 0, 100, 58),
      seed: Number.isSafeInteger(value.seed) && value.seed >= 0 ? value.seed >>> 0 : 24437,
      stock, decorations,
    };
  }

  // Keep the original aquascape at the top level so existing profiles and presets still round-trip.
  function activeHabitat(settings) {
    return settings.environment === 'aquarium' ? settings : settings.habitats[settings.environment];
  }

  function regenerateHabitats(settings, nextSeed) {
    const habitats = Object.fromEntries(Object.entries(settings.habitats).map(([id, habitat]) =>
      [id, {...habitat, seed: nextSeed()}]));
    return {...settings, seed: nextSeed(), habitats};
  }

  function normalizeNightLighting(value, brightness = 100) {
    return {
      nightBrightness: bounded(value.nightBrightness, 20, 200, brightness),
      nightBioluminescence: value.nightBioluminescence !== false,
      glowIntensity: bounded(value.glowIntensity, 0, 200, Math.round(Math.sqrt(brightness / 100) * 100)),
    };
  }

  function normalizeAquarium(input) {
    const value = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const preset = choose(PRESETS, value.preset, 'reef');
    const source = PRESETS[preset];
    const counts = value.stock && typeof value.stock === 'object' && !Array.isArray(value.stock) ? value.stock : source.stock;
    // Add the new residents to older untouched presets and preserve explicit stocking choices.
    const legacyPreset = counts !== source.stock && NEW_INHABITANTS.every((id)=>!Object.hasOwn(counts,id))
      && Object.keys(SPECIES).filter((id)=>!NEW_INHABITANTS.includes(id))
        .every((id)=>(Object.hasOwn(counts,id) ? counts[id] : 0)===(source.stock[id] ?? 0));
    let remaining = STOCK_LIMIT;
    const stock = {};
    for (const [id, species] of Object.entries(SPECIES)) {
      const wanted=Object.hasOwn(counts,id) ? counts[id] : legacyPreset && NEW_INHABITANTS.includes(id) ? source.stock[id] : 0;
      const count=Math.min(remaining,stockCount(wanted,species.max));
      stock[id] = count;
      remaining -= count;
    }
    const dawn = validTime(value.dawn) ? value.dawn : '07:00';
    const dusk = validTime(value.dusk) ? value.dusk : '19:00';
    const growth = choose(CHOICES.growth, value.growth, source.growth);
    const coralDefault = growth===source.growth ? source.coralDensity : growth==='corals' ? 83 : growth==='coralGarden' ? 94 : 0;
    const brightness = bounded(value.brightness, 35, 145, 100);
    return {
      ...botanicalSettings(value, 'aquarium'),
      enabled: value.enabled !== false,
      texturesEnabled: value.texturesEnabled !== false,
      environment: choose(ENVIRONMENTS, value.environment, 'aquarium'),
      habitats: Object.fromEntries(Object.keys(scenery).map((id) => [id, normalizeHabitat(id, value.habitats?.[id])])),
      preset, stock,
      layout: choose(CHOICES.layout, value.layout, source.layout),
      substrate: choose(CHOICES.substrate, value.substrate, source.substrate),
      growth,
      water: choose(CHOICES.water, value.water, source.water),
      tank: choose(CHOICES.tank, value.tank, 'panorama'),
      depth: choose(CHOICES.depth, value.depth, 'standard'),
      current: choose(CHOICES.current, value.current, 'gentle'),
      algae: choose(CHOICES.algae, value.algae, source.algae),
      coralStyle: choose(CHOICES.coralStyle, value.coralStyle, 'mixed'),
      spongeStyle: choose(CHOICES.spongeStyle, value.spongeStyle, 'mixed'),
      rockStyle: choose(CHOICES.rockStyle, value.rockStyle, 'mixed'),
      bubblePattern: choose(CHOICES.bubblePattern, value.bubblePattern, 'mixed'),
      turtleVisits: choose(CHOICES.turtleVisits, value.turtleVisits, 'occasional'),
      lightTone: choose(CHOICES.lightTone, value.lightTone, 'neutral'),
      lightStyle: choose(CHOICES.lightStyle, value.lightStyle, 'vivid'),
      feedType: choose(CHOICES.feedType, value.feedType, 'flakes'),
      rocks: bounded(value.rocks, 0, 100, 58),
      plants: bounded(value.plants, 0, 100, 67),
      algaeDensity: bounded(value.algaeDensity, 0, 100, source.algaeDensity),
      coralDensity: bounded(value.coralDensity, 0, 100, coralDefault),
      spongeDensity: bounded(value.spongeDensity, 0, 100, source.spongeDensity),
      bubbleDensity: bounded(value.bubbleDensity, 0, 100, 41),
      brightness,
      gamma: Number.isFinite(value.gamma) ? bounded(value.gamma*100,65,160,100)/100 : 1,
      ...normalizeNightLighting(value, brightness),
      portion: bounded(value.portion, 1, 3, 2),
      decorations: normalizeDecorations(value.decorations ?? source.decorations),
      lighting: choose(CHOICES.lighting, value.lighting, 'solar'),
      rain: choose(CHOICES.rain, value.rain, 'occasional'),
      motion: choose(CHOICES.motion, value.motion, 'natural'),
      shadows: choose(CHOICES.shadows, value.shadows, value.quality === 'eco' ? 'off' : 'static'),
      ambientOcclusion: value.ambientOcclusion === true,
      antialias: value.antialias === true,
      anisotropicFiltering: value.anisotropicFiltering !== false,
      smartAnimals: value.smartAnimals === true,
      quality: choose(CHOICES.quality, value.quality, 'balanced'),
      dawn: dawn === dusk ? '07:00' : dawn, dusk: dawn === dusk ? '19:00' : dusk,
      bubbles: value.bubbles !== false, touch: value.touch !== false,
      seed: Number.isSafeInteger(value.seed) && value.seed >= 0 ? value.seed % 0x1_0000_0000 : 24437,
    };
  }

  function applyAquariumPreset(current, preset) {
    if (!Object.hasOwn(PRESETS, preset)) return normalizeAquarium(current);
    const { layout, substrate, growth, water, stock, algae, algaeDensity, coralDensity, spongeDensity, decorations = [] } = PRESETS[preset];
    return normalizeAquarium({ ...current, preset, layout, substrate, growth, water, stock, algae, algaeDensity,
      coralDensity, spongeDensity, decorations });
  }

  // Random scenery for the selected environment. Lighting, graphics, touch and behaviour settings
  // are kept; the layout, plants, rocks, decorations and animals are drawn at random. Aquariums start
  // from one of the coherent biotopes and vary it, so fresh- and saltwater species are not mixed.
  const FRESHWATER = ['river', 'riverbank', 'pond'];
  function generateScenery(current, random = Math.random) {
    const settings = normalizeAquarium(current);
    const pick = (list) => list[Math.floor(random() * list.length) % list.length];
    const between = (min, max) => Math.round(min + random() * (max - min));
    const seed = () => Math.floor(random() * 0x1_0000_0000) >>> 0;
    function spread(types, count, sizes = [70, 150]) {
      const placed = [];
      for (let attempt = 0; placed.length < count && attempt < count * 12; attempt++) {
        const candidate = { type: pick(types), x: between(-88, 88), depth: between(18, 88),
          size: between(...sizes), rotation: between(-60, 60) };
        if (placed.every((item) => Math.abs(item.x - candidate.x) > 34 || Math.abs(item.depth - candidate.depth) > 30)) placed.push(candidate);
      }
      return placed;
    }
    if (settings.environment === 'aquarium') {
      const preset = pick(Object.keys(PRESETS));
      const base = applyAquariumPreset(settings, preset);
      const fresh = FRESHWATER.includes(preset);
      const biome = Object.entries(PRESETS).filter(([id]) => FRESHWATER.includes(id) === fresh);
      const pool = [...new Set(biome.flatMap(([, entry]) => Object.keys(entry.stock)))];
      const stock = {};
      for (const [id, amount] of Object.entries(PRESETS[preset].stock)) {
        if (random() < .82) stock[id] = Math.max(1, Math.round(amount * (.6 + random() * .8)));
      }
      for (let extra = between(1, 3); extra > 0; extra--) {
        const id = pick(pool);
        stock[id] = (stock[id] ?? 0) + between(1, Math.max(1, Math.min(4, SPECIES[id].max)));
      }
      const marine = ['arch', 'wreck', 'ruins', 'vent', 'sponge', 'boulders', 'kelpPatch', 'redAlgae', 'tubeSponges', 'fanSponge', 'musselBed', 'coralThicket', 'anemone'];
      const river = ['driftwood', 'jar', 'ruins', 'boulders'];
      const decorations = [...(PRESETS[preset].decorations ?? []), ...spread(fresh ? river : marine, between(0, 3))];
      return normalizeAquarium({ ...base, stock, decorations, seed: seed(),
        rockStyle: pick(Object.keys(CHOICES.rockStyle)), coralStyle: pick(Object.keys(CHOICES.coralStyle)),
        spongeStyle: pick(Object.keys(CHOICES.spongeStyle)), current: pick(['calm', 'gentle', 'gentle', 'strong']),
        water: random() < .75 ? base.water : pick(Object.keys(CHOICES.water)),
        layout: random() < .7 ? base.layout : pick(Object.keys(CHOICES.layout)),
        rocks: between(30, 85), plants: between(40, 90), turtleVisits: pick(Object.keys(CHOICES.turtleVisits)),
        algaeDensity: Math.max(0, Math.min(100, base.algaeDensity + between(-20, 20))),
        coralDensity: base.coralDensity ? Math.max(0, Math.min(100, base.coralDensity + between(-20, 15))) : 0,
        spongeDensity: base.spongeDensity ? Math.max(0, Math.min(100, base.spongeDensity + between(-20, 20))) : 0 });
    }
    const environment = settings.environment;
    const habitat = settings.habitats[environment];
    const catalog = scenery[environment];
    const species = Object.keys(fauna.SPECIES[environment]);
    const chosen = new Set();
    for (let count = between(4, 8); chosen.size < Math.min(count, species.length);) chosen.add(pick(species));
    const stock = Object.fromEntries(species.map((id) => [id, chosen.has(id)
      ? between(1, Math.max(1, Math.min(4, fauna.SPECIES[environment][id].max))) : 0]));
    const plants = Object.keys(catalog.plants);
    const next = { ...habitat, stock, seed: seed(),
      plant: random() < .4 ? 'mixed' : pick(plants),
      plants: between(40, 90), rocks: between(25, 80),
      botanicalPlants: between(120, 300), botanicalRocks: between(30, 200), botanicalObjects: between(4, 30),
      decorations: spread(Object.keys(catalog.decorations), between(1, 4)) };
    return normalizeAquarium({ ...settings, habitats: { ...settings.habitats, [environment]: next } });
  }

  const wrap = (minutes) => ((minutes % 1440) + 1440) % 1440;
  const minutesOf = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  function smooth(from, to, value) {
    const x = Math.min(1, Math.max(0, (value - from) / (to - from)));
    return x * x * (3 - 2 * x);
  }

  function solarElevation(date, latitude, longitude) {
    // NOAA general solar-position equations, with time and annual phase expressed in UTC.
    // https://gml.noaa.gov/grad/solcalc/solareqns.PDF
    const rad = Math.PI / 180;
    const year = date.getUTCFullYear();
    const begin = Date.UTC(year, 0, 1);
    const fraction = 2 * Math.PI * (date.getTime() - begin - 43_200_000) / (Date.UTC(year + 1, 0, 1) - begin);
    const c = Math.cos(fraction), s = Math.sin(fraction), c2 = Math.cos(2 * fraction), s2 = Math.sin(2 * fraction);
    const equation = 229.18 * (.000075 + .001868 * c - .032077 * s - .014615 * c2 - .040849 * s2);
    const declination = .006918 - .399912 * c + .070257 * s - .006758 * c2 + .000907 * s2
      - .002697 * Math.cos(3 * fraction) + .00148 * Math.sin(3 * fraction);
    const minutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
    const hourAngle = (wrap(minutes + equation + 4 * longitude) / 4 - 180) * rad;
    const lat = latitude * rad;
    const sine = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
    return Math.asin(Math.min(1, Math.max(-1, sine))) / rad;
  }

  function aquariumLight(settings, date, location) {
    const { latitude, longitude } = location ?? {};
    let elevation;
    if (settings.lighting === 'solar' && Number.isFinite(latitude) && Math.abs(latitude) <= 90
      && Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
      elevation = solarElevation(date, latitude, longitude);
    } else {
      const elapsed = wrap(date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60 - minutesOf(settings.dawn));
      const length = wrap(minutesOf(settings.dusk) - minutesOf(settings.dawn));
      if (elapsed < length) elevation = 52 * Math.sin(Math.PI * elapsed / length);
      else elevation = -46 * Math.sin(Math.PI * (elapsed - length) / (1440 - length));
    }
    return { day: smooth(-6, 23, elevation), twilight: smooth(-11, -2, elevation) * (1 - smooth(1, 19, elevation)) };
  }

  // Saved habitats keep what makes a habitat itself: the environment, its scenery, decorations and
  // residents, the light tone, brightness and rain. Graphics, schedule, behaviour and touch settings stay
  // as they are when one is recalled, and so do the other environments.
  const SAVED_LIMIT = 40;
  const NAME_LIMIT = 48;
  const LOOK_FIELDS = ['lightTone', 'brightness', 'rain'];
  const AQUARIUM_SCENE_FIELDS = ['preset', 'stock', 'layout', 'substrate', 'growth', 'water', 'tank', 'depth', 'current',
    'algae', 'coralStyle', 'spongeStyle', 'rockStyle', 'bubblePattern', 'turtleVisits', 'rocks', 'plants', 'algaeDensity',
    'coralDensity', 'spongeDensity', 'bubbleDensity', 'decorations', 'seed', 'plantsOnly', 'botanicalPlants',
    'botanicalRocks', 'botanicalObjects'];
  const pick = (source, keys) => Object.fromEntries(keys.filter((key) => Object.hasOwn(source, key)).map((key) => [key, source[key]]));

  function captureHabitat(current) {
    const settings = normalizeAquarium(current);
    const { environment } = settings;
    const scene = environment === 'aquarium' ? pick(settings, AQUARIUM_SCENE_FIELDS) : { ...settings.habitats[environment] };
    delete scene.texturesEnabled;
    return { environment, look: pick(settings, LOOK_FIELDS), scene };
  }

  function applySavedHabitat(current, saved) {
    const settings = normalizeAquarium(current);
    const environment = choose(ENVIRONMENTS, saved?.environment, null);
    if (!environment) return settings;
    const scene = saved.scene && typeof saved.scene === 'object' && !Array.isArray(saved.scene) ? saved.scene : {};
    const look = saved.look && typeof saved.look === 'object' && !Array.isArray(saved.look) ? pick(saved.look, LOOK_FIELDS) : {};
    if (environment === 'aquarium') {
      return normalizeAquarium({ ...settings, ...look, ...pick(scene, AQUARIUM_SCENE_FIELDS), environment });
    }
    const habitat = { ...scene, texturesEnabled: settings.habitats[environment].texturesEnabled };
    return normalizeAquarium({ ...settings, ...look, environment, habitats: { ...settings.habitats, [environment]: habitat } });
  }

  const savedName = (value) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, NAME_LIMIT) : '';

  // A list of named habitats: names are unique regardless of case, and every entry is a valid habitat.
  function normalizeSavedHabitats(input) {
    if (!Array.isArray(input)) return [];
    const seen = new Set(), ids = new Set(), list = [];
    for (const entry of input) {
      if (list.length >= SAVED_LIMIT) break;
      const name = savedName(entry?.name);
      if (!name || seen.has(name.toLocaleLowerCase()) || !Object.hasOwn(ENVIRONMENTS, entry?.environment)) continue;
      const habitat = captureHabitat(applySavedHabitat(normalizeAquarium(), entry));
      let id = typeof entry.id === 'string' && /^[a-z0-9-]{1,40}$/.test(entry.id) && !ids.has(entry.id) ? entry.id : '';
      for (let n = list.length + 1; !id || ids.has(id); n++) id = 'habitat-' + n;
      seen.add(name.toLocaleLowerCase()); ids.add(id);
      list.push({ id, name, ...habitat });
    }
    return list;
  }

  // The saved habitat that the current settings show, if any.
  function matchSavedHabitat(current, list) {
    const signature = JSON.stringify(captureHabitat(current));
    return (Array.isArray(list) ? list : []).find((entry) => JSON.stringify({ environment: entry.environment,
      look: entry.look, scene: entry.scene }) === signature) ?? null;
  }

  function habitatFrameRate(quality, powerSaver) {
    return powerSaver ? 20 : quality === 'eco' ? 30 : 60;
  }

  function habitatRenderSettings(settings, powerSaver) {
    if (!powerSaver) return settings;
    return { ...settings, powerSaver, ambientOcclusion: false, antialias: false, anisotropicFiltering: false,
      shadows: settings.shadows === 'dynamic' ? 'static' : settings.shadows };
  }

  const aquarium = { SPECIES, PRESETS, CHOICES, DECORATIONS, DECORATION_LIMIT, STOCK_LIMIT, ENVIRONMENTS, activeHabitat,
    habitatFrameRate, habitatRenderSettings,
    normalizeAquarium, normalizeNightLighting, regenerateHabitats, applyAquariumPreset, generateScenery, aquariumLight, solarElevation,
    SAVED_LIMIT, NAME_LIMIT, captureHabitat, applySavedHabitat, normalizeSavedHabitats, matchSavedHabitat, savedName };
  if (typeof module === 'object') module.exports = aquarium;
  else window.LastraAquariumSettings = aquarium;
}
