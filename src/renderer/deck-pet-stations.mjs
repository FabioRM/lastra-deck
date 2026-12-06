const STYLES = {
  grove: { bed: 'nest', bath: 'spring', food: 'berries', textile: '#d8ab72', dish: '#a97756' },
  moon: { bed: 'cushion', bath: 'spring', food: 'berries', textile: '#bd9cde', dish: '#897db6' },
  tide: { bed: 'nest', bath: 'shell', food: 'fruit', textile: '#eeab96', dish: '#5f9d9b' },
  aurora: { bed: 'cushion', bath: 'spring', food: 'berries', textile: '#a0dfea', dish: '#5c8caf' },
  oasis: { bed: 'cushion', bath: 'spring', food: 'fruit', textile: '#e09864', dish: '#c78764' },
  orbit: { bed: 'pod', bath: 'rinse', food: 'cubes', textile: '#aaaeea', dish: '#6666a8' },
  neon: { bed: 'pod', bath: 'rinse', food: 'cubes', textile: '#c87dad', dish: '#8c62a0' },
  cyber: { bed: 'pod', bath: 'rinse', food: 'fruit', textile: '#81bdab', dish: '#468a86' },
  workshop: { bed: 'pod', bath: 'rinse', food: 'cubes', textile: '#e5aa75', dish: '#a1664d' },
  canopy: { bed: 'nest', bath: 'spring', food: 'fruit', textile: '#abd3b6', dish: '#639a84' },
  archive: { bed: 'cushion', bath: 'shell', food: 'berries', textile: '#a692c7', dish: '#976d62' },
};

export const ROBOTS = new Set(['robodog', 'drone', 'rover']);

export function careStations(habitat, layout, side, species) {
  const look = STYLES[habitat];
  // A robot charges instead of sleeping in a nest and takes energy cells instead of berries: in the
  // natural habitats it gets a charging pad lit like a lantern or a crystal.
  const charger = ROBOTS.has(species) && look.bed !== 'pod';
  return [
    { id: 'bed', action: 'sleep', label: charger ? 'Charger' : 'Bed', x: -side * layout.rx * .63, z: .68,
      height: charger ? .62 : .36, width: .69, form: 'rest', style: charger ? 'charger' : look.bed, color: look.textile,
      elevation: charger ? .09 : .23 },
    { id: 'food', action: 'feed', label: 'Food bowl', x: -side * .33, z: 1.38,
      height: .32, width: .34, form: 'food', style: ROBOTS.has(species) ? 'cubes' : look.food, color: look.dish },
    { id: 'bath', action: 'wash', label: 'Bath', x: side * layout.rx * .42, z: 1.31,
      height: look.bath === 'rinse' ? .56 : .30, width: .49, form: 'bath', style: look.bath, color: '#7fe8e3' },
  ];
}

function buildBed(model, base, { style, color }, theme) {
  const { mesh } = model;
  if (style === 'charger') {
    // A low pad with a glowing ring, and a post topped with a lit crystal, like a lantern.
    mesh(base, 'column', theme.soil, [0, .035, 0], [.62, .07, .40]);
    mesh(base, 'column', theme.rim, [0, .078, 0], [.55, .02, .35]);
    const ring = mesh(base, 'ring', theme.light, [0, .092, 0], [.47, .30, 1], 'glow');
    ring.rotation.x = -Math.PI / 2;
    mesh(base, 'column', theme.soil, [-.52, .27, -.26], [.045, .48, .045]);
    mesh(base, 'crystal', theme.light, [-.52, .56, -.26], [.09, .16, .09], 'glow');
    mesh(base, 'cap', theme.rim, [-.52, .66, -.26], [.16, .12, .16]);
    return;
  }
  if (style === 'pod') {
    mesh(base, 'box', theme.soil, [0, .089, 0], [1.41, .17, .83]);
    mesh(base, 'box', color, [0, .178, .025], [1.19, .104, .64]);
    mesh(base, 'box', theme.rim, [0, .26, -.39], [1.44, .20, .13]);
    for (const x of [-.59, .59]) mesh(base, 'box', theme.light, [x, .13, .426], [.10, .028, .025], 'glow');
  } else {
    mesh(base, 'ball', style === 'nest' ? theme.rim : theme.soil, [0, .087, 0], [.75, .13, .45]);
    mesh(base, 'ball', color, [0, .153, .023], [.67, .088, .37]);
    if (style === 'nest') {
      for (const degrees of [5, 35, 65, 95, 125, 155, 185]) {
        const angle = degrees * Math.PI / 180;
        mesh(base, 'foliage', theme.plants[1], [.68 * Math.cos(angle), .18, -.37 * Math.sin(angle)],
          [.18, .088, .084]).rotation.y = -angle;
      }
    } else {
      for (const x of [-.35, -.18, 0, .18, .35]) mesh(base, 'box', theme.light, [x, .152, .368], [.075, .022, .013]);
    }
  }
  mesh(base, style === 'pod' ? 'box' : 'ball', theme.sky, [-.35, .248, -.22],
    style === 'pod' ? [.39, .095, .30] : [.22, .061, .15]).rotation.y = -.14;
}

function buildBowl(model, base, { style, color }, theme) {
  const { mesh } = model;
  mesh(base, 'ball', theme.soil, [0, .075, 0], [.33, .082, .28]);
  mesh(base, 'ball', color, [0, .134, 0], [.36, .098, .30]);
  mesh(base, 'ball', theme.light, [0, .202, 0], [.319, .031, .256]);
  mesh(base, 'ball', theme.rim, [0, .219, 0], [.273, .025, .212]);
  for (const [index, [x, z]] of [[-.15, .07], [-.045, -.09], [.12, -.057], [.13, .105], [-.015, .111]].entries()) {
    const food = ['#ec826e', '#f5bd61', '#f6db8c'][index % 3];
    if (style === 'cubes') {
      mesh(base, 'box', index % 2 ? food : theme.accent, [x, .27, z], [.101, .101, .10]).rotation.y = index * .69;
    } else {
      const tall = style === 'fruit' ? .077 : .057;
      mesh(base, 'ball', style === 'fruit' || index % 2 ? food : '#cf669c', [x, .262, z], [.074, tall, .063]);
      if (style === 'fruit') mesh(base, 'foliage', theme.plants[1], [x + .026, .332, z], [.053, .018, .029]);
    }
  }
}

function buildBath(model, base, { style, color }, theme) {
  const { mesh, group } = model;
  const trim = style === 'shell' ? '#d890a6' : theme.stone;
  mesh(base, 'ball', theme.rim, [0, .07, 0], [.55, .099, .39]);
  mesh(base, 'ball', trim, [0, .127, 0], [.52, .084, .365]);
  mesh(base, 'ball', '#2a8c97', [0, .181, .015], [.432, .049, .286]);
  mesh(base, 'ball', color, [.09, .218, -.04], [.29, .014, .18]);
  const ripple = mesh(base, 'ring', '#cefff4', [0, .234, .04], [.29, .167, 1], 'glow');
  ripple.rotation.x = -Math.PI / 2;
  if (style === 'rinse') {
    mesh(base, 'column', theme.soil, [-.36, .277, -.20], [.057, .48, .057]);
    mesh(base, 'box', theme.stone, [-.23, .50, -.20], [.34, .10, .11]);
    mesh(base, 'box', color, [-.095, .433, -.20], [.14, .034, .12], 'glow');
    for (const x of [-.14, -.092, -.044]) mesh(base, 'ball', color, [x, .35 - x * .28, -.20], [.021, .049, .02]);
  } else if (style === 'shell') {
    const shell = group(base, -.23, .25, -.21);
    mesh(shell, 'ball', trim, [0, .06, 0], [.27, .16, .073]).rotation.z = -.20;
    for (const x of [-.14, -.07, 0, .07, .14]) {
      mesh(shell, 'ball', theme.light, [x, .082, .055], [.029, .113 - Math.abs(x) * .25, .024]).rotation.z = -x * 3;
    }
  } else {
    for (const [x, z, size] of [[-.31, -.21, .16], [-.08, -.27, .17], [.23, -.24, .14]]) {
      mesh(base, 'foliage', theme.stone, [x, .20, z], [size, size * .61, size * .64], 'facet', 'stone');
    }
    mesh(base, 'ball', color, [-.085, .294, -.19], [.045, .034, .057]);
  }
}

const build = { bed: buildBed, food: buildBowl, bath: buildBath };

export function buildCareStation(model, scene, feature, theme) {
  const base = model.group(scene, feature.x, 0, feature.z);
  build[feature.id](model, base, feature, theme);
}
