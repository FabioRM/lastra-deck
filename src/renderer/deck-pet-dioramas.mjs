// A soft additive glow beside a lamp; the night glow brightens it.
function halo(model, parent, name, color, position, size, opacity = .2) {
  const glow = model.mesh(parent, 'disc', model.radial(name, color, opacity, true), position, [size, size, 1]);
  glow.material.userData.halo = true;
  return glow;
}

function cog(model, parent, x, y, radius, hubs, teethCount = 11) {
  const { group, mesh } = model;
  const wheel = group(parent, x, y, .14);
  wheel.userData.moving = true;
  const plate = mesh(wheel, 'column', hubs[0], [0, 0, 0], [radius, .115, radius]);
  plate.rotation.x = Math.PI / 2;
  const hub = mesh(wheel, 'column', hubs[1], [0, 0, .073], [radius * .51, .09, radius * .51]);
  hub.rotation.x = Math.PI / 2;
  for (let index = 0; index < teethCount; index++) {
    const angle = index / teethCount * Math.PI * 2;
    const pos = [Math.cos(angle) * radius, Math.sin(angle) * radius, 0];
    mesh(wheel, 'box', hubs[0], pos, [radius * .35, radius * .28, .115]).rotation.z = angle;
  }
  for (let index = 0; index < 4; index++) {
    const angle = index * Math.PI / 2;
    mesh(wheel, 'box', '#513b48', [Math.cos(angle) * radius * .65, Math.sin(angle) * radius * .65, .062],
      [radius * .26, radius * .20, .021]).rotation.z = angle;
  }
  mesh(wheel, 'facet', '#ffc186', [0, 0, .141], [radius * .19, radius * .19, .046]);
  model.batch(wheel);
  return wheel;
}

export function makeWorkshop(model, island, theme) {
  const { group, mesh, link } = model;
  const wall = group(island, .07, 0, -1.26);
  mesh(wall, 'box', '#544653', [0, .72, 0], [2.56, 1.43, .31]);
  for (const x of [-1.16, 1.16]) mesh(wall, 'box', '#915e51', [x, .82, .16], [.15, 1.66, .18]);
  mesh(wall, 'box', '#b17456', [0, 1.62, .155], [2.54, .145, .19]);
  const wheels = [cog(model, wall, -.38, .95, .51, ['#ce8455', '#f1af69']),
    cog(model, wall, .39, 1.12, .30, ['#ab6554', '#ce835e'], 8),
    cog(model, wall, .71, .68, .27, ['#dc9c62', '#d67e56'], 7)];
  for (const side of [-1, 1]) {
    const pipe = group(island, side * 1.60, .04, -.96);
    pipe.rotation.y = side * .18;
    mesh(pipe, 'box', '#695059', [0, .14, 0], [.57, .28, .55]);
    const color = side < 0 ? '#bd7761' : '#a38068';
    link(pipe, 'column', color, [0, .28, 0], [0, 1.26, 0], .11);
    mesh(pipe, 'ball', color, [.06, 1.26, 0], [.121, .112, .112]);
    link(pipe, 'column', color, [.03, 1.26, 0], [side * -.31, 1.26, 0], .091);
    for (const y of [.35, .75, 1.09]) mesh(pipe, 'column', '#da9a71', [0, y, 0], [.139, .055, .139]);
    mesh(pipe, 'ball', theme.accent, [0, .16, .29], [.093, .071, .041], 'glow');
    halo(model, pipe, 'workshop lamp', theme.accent, [0, .17, .33], .42);
  }
  const dial = group(island, -1.46, 0, .22);
  mesh(dial, 'box', '#594858', [0, .286, 0], [.52, .57, .49]);
  mesh(dial, 'box', '#bc845e', [0, .565, 0], [.59, .095, .55]);
  const bezel = mesh(dial, 'column', '#e6ab69', [0, .83, .042], [.295, .15, .295]);
  bezel.rotation.x = Math.PI / 2;
  const face = mesh(dial, 'column', '#685057', [0, .83, .12], [.237, .037, .237]);
  face.rotation.x = Math.PI / 2;
  const needle = group(dial, 0, .83, .165);
  needle.userData.moving = true;
  mesh(needle, 'box', theme.light, [0, .087, 0], [.033, .19, .038], 'glow');
  mesh(dial, 'facet', theme.accent, [0, .83, .188], [.056, .056, .03], 'glow');
  halo(model, dial, 'dial glow', theme.light, [0, .83, .21], .62, .16);
  return (time, pulse) => {
    for (const [index, wheel] of wheels.entries()) {
      wheel.rotation.z = [1, -1.5, 1.8][index] * (.18 * time + .59 * pulse);
    }
    needle.rotation.z = .31 + Math.sin(time * .68) * .18 - pulse * 1.6;
  };
}

export function makeCanopy(model, island, theme) {
  const { group, mesh, link } = model;
  for (const [index, [x, z, height]] of [[-1.43, -1.09, 2.24], [.02, -1.47, 2.46], [1.46, -1.01, 1.96]].entries()) {
    const tree = group(island, x, 0, z);
    const wood = '#7c8266';
    link(tree, 'column', wood, [0, 0, 0], [.15, height * .68, 0], .126);
    for (const [side, scale] of [[-1, .72], [1, .88], [0, 1]]) {
      const twig = [side * .48 + .09, height * scale, -.06];
      link(tree, 'column', wood, [.08, height * .51, 0], twig, .066);
      mesh(tree, 'foliage', theme.plants[(index + 1 + side) % 3], twig, [.64, .31, .52], 'facet');
      mesh(tree, 'foliage', theme.plants[2], [twig[0] + .13, twig[1] + .18, twig[2]], [.43, .25, .36], 'facet');
    }
    const cloud = group(island, x * 1.55, .75 + index * .32, -1.70);
    for (const [offset, up, size] of [[-.40, .03, .38], [-.01, .16, .55], [.46, -.03, .36]]) {
      mesh(cloud, 'ball', '#d4f5e7', [offset, up, 0], [size, size * .51, size * .51]);
    }
  }
  for (const x of [-.35, .84]) mesh(island, 'column', '#907e62', [x, .31, -.74], [.065, .59, .065]);
  for (let index = 0; index < 6; index++) {
    const x = -.34 + index * .227;
    mesh(island, 'box', index % 2 ? '#ba9e6f' : '#d0b385', [x, .14 - Math.sin(index / 5 * Math.PI) * .08, -.75], [.201, .062, .35]);
  }
  for (const z of [-.91, -.59]) {
    link(island, 'column', '#c4b28d', [-.35, .42, z], [.24, .31, z], .025);
    link(island, 'column', '#c4b28d', [.24, .31, z], [.84, .42, z], .025);
  }
  const frame = group(island, -1.64, 0, .02);
  link(frame, 'column', '#8b846d', [-.18, 0, 0], [-.18, 1.29, 0], .051);
  link(frame, 'column', '#a39370', [-.19, 1.23, 0], [.32, 1.23, 0], .047);
  const chime = group(frame, .052, 1.21, .015);
  chime.userData.moving = true;
  mesh(chime, 'cone', '#c5a26b', [0, -.12, 0], [.26, .155, .17]);
  for (const [x, length] of [[-.13, .36], [0, .54], [.13, .41]]) {
    mesh(chime, 'column', '#ffe0a9', [x, -.18 - length * .5, .014], [.032, length, .033]);
  }
  mesh(chime, 'facet', theme.accent, [0, -.77, 0], [.062, .09, .042], 'glow');
  halo(model, chime, 'chime glow', theme.accent, [0, -.77, .05], .38);
  return (time, pulse) => {
    chime.rotation.z = Math.sin(time * 1.5) * .10 + Math.sin(time * 9) * pulse * .52;
    chime.rotation.x = Math.cos(time * 1.23) * (.06 + pulse * .21);
  };
}

export function makeArchive(model, island, theme) {
  const { group, mesh } = model;
  const wood = '#65506a';
  const spines = ['#b57680', '#b897bc', '#e4b382', '#6c94ae', '#8c82b7'];
  for (const [index, [x, z, height]] of [[-1.50, -.95, 1.64], [-.50, -1.32, 2.18], [.59, -1.26, 1.83], [1.61, -.83, 1.39]].entries()) {
    const shelf = group(island, x, 0, z);
    shelf.rotation.y = -x * .14;
    mesh(shelf, 'box', '#423a5b', [0, height * .5, -.05], [.88, height, .31]);
    for (const side of [-1, 1]) mesh(shelf, 'box', wood, [side * .42, height * .5, .07], [.103, height, .35]);
    for (let y = .10; y < height - .25; y += .42) {
      mesh(shelf, 'box', '#86677d', [0, y, .09], [.91, .065, .41]);
      for (let row = 0; row < 5; row++) {
        const xx = -.30 + row * .145;
        const bookHeight = .19 + .025 * ((index + row * 3) % 5);
        const spine = mesh(shelf, 'box', spines[(index + row + Math.round(y * 3)) % 5],
          [xx, y + bookHeight * .5 + .035, .187], [.094, bookHeight, .16]);
        spine.rotation.z = row === 4 ? -.16 : 0;
        mesh(spine, 'box', theme.light, [0, -bookHeight * .21, .080], [.069, .015, .010]);
      }
    }
    mesh(shelf, 'box', '#a67e82', [0, height + .025, .075], [.96, .088, .42]);
    mesh(shelf, 'box', '#bc9580', [0, height + .079, .075], [.77, .027, .34]);
    mesh(shelf, 'facet', theme.light, [0, height + .177, .16], [.07, .09, .054], 'glow');
    halo(model, shelf, 'reading lamp', theme.light, [0, height + .19, .2], .5);
  }
  const plinth = group(island, 1.42, 0, .21);
  mesh(plinth, 'box', '#8f7188', [0, .075, 0], [.58, .15, .48]);
  mesh(plinth, 'column', wood, [0, .35, 0], [.16, .60, .175]);
  const lectern = group(plinth, 0, .63, 0);
  lectern.rotation.x = .27;
  mesh(lectern, 'box', '#a57b78', [0, 0, 0], [.78, .107, .55]);
  const leaves = [];
  for (const side of [-1, 1]) {
    const page = group(lectern, 0, .087, 0);
    page.userData.moving = true;
    leaves.push({ page, side });
    mesh(page, 'box', '#e7cfa6', [side * .168, 0, .012], [.332, .063, .417]);
    mesh(page, 'box', theme.light, [side * .168, .038, .008], [.321, .018, .402]);
    for (const [x, z, size] of [[.086, -.108, .04], [.217, -.047, .025], [.247, .078, .05], [.115, .124, .025]]) {
      mesh(page, 'facet', '#ad83b8', [side * x, .051, z], [size, .011, size]);
    }
  }
  return (time, pulse) => {
    for (const { page, side } of leaves) page.rotation.z = side * (.17 + pulse * (.51 + .17 * Math.sin(time * 8)));
  };
}
