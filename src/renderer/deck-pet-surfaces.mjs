import * as THREE from '../../node_modules/three/build/three.module.js';

// Surfaces and night glow for the pet scene.
//
// Companions use soft, low-contrast detail in object space so it follows every part as it moves:
// plush fur, layered plumage, freckled skin and panelled metal. Scenery uses world space so the
// detail has the same density on a pebble and on the island: grass, moss, sand, snow, soil, rock,
// bark, foliage, crystal, metal floor plates and wooden planks. Fine detail fades out before it
// becomes smaller than a few pixels, and relief comes only from the broad shapes, so nothing
// shimmers or breaks into blocks on the panel.
//
// At night, luminous parts glow in their own colour: cheeks and inner ears, crystals, mushrooms,
// blossoms, accent shrubs, corals and the seams of metal floors. Additive halos brighten with them.
//
// Ambient occlusion dims the sky light where something crowds it: a baked map of the scenery's
// footprints darkens the ground beside trunks, rocks and shelves and the foot of each object, and
// spheres standing in for the pet's body and head and for the critters shade what lies under and
// beside them, so the chin shades the chest and the paws sit in a soft contact shadow. Leaves and
// grass sway in the wind and part around the pet as it brushes past, and rain leaves the ground
// darker and glossier so that it mirrors the sky.

const FINISHES = {
  grain: 0, coat: 1, feather: 2, skin: 3, brushed: 4, leaf: 10, canopy: 10, wood: 6, crystal: 7, stone: 8,
  sediment: 12, eye: 9, grass: 11, sand: 12, snow: 13, moss: 14, plate: 15, planks: 16, soil: 17, snowrock: 18,
};
const COMPANION = new Set([1, 2, 3, 4, 9]);
// Leaves and grass blades bend; trunks, rock and the island's ground stay put.
const BENDY = new Set([10]);
const SPHERES = 6;
// Luminous parts at night by default; tagged materials add their own strength.
const LUMINOUS = { 7: .9, 15: .55 };

const SURFACE_GLSL = /* glsl */`
  varying vec3 petPoint;
  varying vec3 petWorld;
  uniform float petTextured;
  uniform float petGlow;
  uniform vec3 petGlowColor;
  uniform float petOcclusion;
  uniform vec4 petSpheres[${SPHERES}];
  uniform sampler2D petField;
  uniform vec4 petFieldBounds;
  uniform float petWet;
  uniform float petLivery;
  // Sky hidden by a sphere, seen from a point with this normal (zero behind or beside it).
  float petSphereShade(vec3 p, vec3 n, vec4 sphere) {
    if (sphere.w <= 0.) return 0.;
    vec3 toward = sphere.xyz - p;
    float distanceToCentre = length(toward);
    float facing = clamp(dot(n, toward / max(distanceToCentre, 1e-4)), 0., 1.);
    float ratio = sphere.w / max(distanceToCentre, sphere.w);
    return facing * ratio * ratio;
  }
  float petAmbientOcclusion(vec3 p, vec3 n) {
    vec2 uv = clamp((p.xz - petFieldBounds.xy) * petFieldBounds.zw, 0., 1.);
    float crowd = texture2D(petField, uv).r;
    float reach = .22 + .40 * crowd;
    float open = 1. - .82 * crowd * (1. - smoothstep(0., reach, p.y)) * (.60 + .40 * max(n.y, 0.));
    for (int i = 0; i < ${SPHERES}; i++) open *= 1. - .9 * petSphereShade(p, n, petSpheres[i]);
    return clamp(open, 0., 1.);
  }
  float petHash(vec3 p) {
    p = fract(p * .3183099 + .1);
    p *= 17.;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float petNoise(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(petHash(i), petHash(i + vec3(1, 0, 0)), f.x), mix(petHash(i + vec3(0, 1, 0)), petHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(petHash(i + vec3(0, 0, 1)), petHash(i + vec3(1, 0, 1)), f.x), mix(petHash(i + vec3(0, 1, 1)), petHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float petFbm(vec3 p) {
    float sum = 0., amplitude = .5;
    for (int i = 0; i < 4; i++) {
      sum += amplitude * petNoise(p);
      p = p * 2.03 + 17.1;
      amplitude *= .5;
    }
    return sum / .9375;
  }
  // 1 while one period of a pattern with this frequency spans several pixels, fading to 0 below that.
  float petDetail(float frequency) {
    return 1. - smoothstep(.22, .55, length(fwidth(petPoint)) * frequency);
  }
  // A line of the given width that keeps at least about a pixel and a half on screen.
  float petLine(float distanceToLine, float coordinate, float width) {
    float pixel = fwidth(coordinate);
    return 1. - smoothstep(width, width + pixel * 1.5, distanceToLine);
  }
  // Returns the broad relief; changes colour, roughness and the night pattern in place.
  float petSurface(vec3 p, float finish, inout vec3 albedo, inout float roughness, inout float pattern) {
    float tone = petFbm(p * 2.1) - .5;
    if (finish < .5) {
      albedo *= 1. + tone * .12;
      return tone;
    }
    if (finish < 1.5) {
      // Plush fur: broad tufts, combed fibres and a slightly darker undercoat.
      float fibre = petNoise(p * vec3(44., 9., 44.) + tone * 3.) - .5;
      albedo *= 1. + tone * .16 + fibre * .10 * petDetail(44.);
      roughness = clamp(roughness + .05, 0., 1.);
      return tone * .7;
    }
    if (finish < 2.5) {
      // Plumage: soft rows of rounded feathers over a gentle tone.
      vec2 rows = vec2(atan(p.z, p.x) * 2.3, p.y * 5.4);
      rows.x += floor(rows.y) * .5;
      vec2 cell = fract(rows) - .5;
      float feather = smoothstep(.55, .12, length(cell * vec2(1., 1.55)));
      float visible = petDetail(9.);
      albedo *= 1. + tone * .12 + (feather - .5) * .11 * visible;
      return tone * .5 + feather * .25 * visible;
    }
    if (finish < 3.5) {
      // Moist skin: mottling, freckles and a glossy surface.
      float freckles = smoothstep(.64, .76, petNoise(p * 8.5 + 3.)) * petDetail(8.5);
      albedo *= 1. + tone * .14;
      albedo = mix(albedo, albedo * vec3(.80, .66, .78), freckles * .55);
      roughness = clamp(roughness - .12, .05, 1.);
      return tone * .6;
    }
    if (finish < 4.5) {
      // Brushed metal: fine lathe streaks and two thin panel seams per part, instead of repeating bands.
      float streaks = petNoise(vec3(length(p.xz) * 3., p.y * 70., 1.7)) - .5;
      float seam = max(petLine(abs(p.y - .42), p.y, .011), petLine(abs(p.y + .38), p.y, .011));
      albedo *= (1. + streaks * .06 * petDetail(70.) + tone * .05) * (1. - seam * .22);
      roughness = clamp(roughness + streaks * .10 * petDetail(70.), .05, 1.);
      pattern = seam;
      return -seam * .3;
    }
    if (finish < 6.5) {
      // Bark: long furrows broken into plates.
      float furrows = petNoise(p * vec3(15., 1.8, 15.));
      albedo *= .9 + .22 * furrows * petDetail(15.) + tone * .14;
      return furrows * .5 * petDetail(15.) + tone * .4;
    }
    if (finish < 7.5) {
      // Crystal: a clear body with growth bands catching the light.
      float bands = .5 + .5 * sin(p.y * 22. + tone * 6.);
      albedo *= 1. + tone * .10 + (bands - .5) * .08 * petDetail(22.);
      roughness = clamp(roughness - .12, .04, 1.);
      pattern = .6 + .4 * bands;
      return tone * .3;
    }
    if (finish < 8.5) {
      // Rock: broad mottling, fine grains and patches of lichen.
      float grains = petNoise(p * 17.) - .5;
      float lichen = smoothstep(.62, .80, petFbm(p * 1.9 + 5.));
      albedo *= 1. + tone * .30 + grains * .10 * petDetail(17.);
      albedo = mix(albedo, albedo * vec3(.90, 1.06, .84), lichen * .5);
      return tone;
    }
    if (finish < 9.5) return 0.;
    if (finish < 10.5) {
      // Foliage: clusters of leaves with lighter tips and darker gaps.
      float clusters = smoothstep(.5, .85, petNoise(p * 6.5));
      albedo *= 1. + tone * .24;
      albedo = mix(albedo, albedo * vec3(1.12, 1.19, 1.04), clusters * .55 * petDetail(6.5));
      pattern = clusters;
      return tone + clusters * .3 * petDetail(6.5);
    }
    if (finish < 11.5) {
      // Grass: a meadow with drier patches and fine blades.
      float dry = smoothstep(.55, .82, petFbm(p * .55 + 9.));
      float blades = petNoise(p * vec3(36., 1., 36.)) - .5;
      albedo *= 1. + tone * .22 + blades * .12 * petDetail(36.);
      albedo = mix(albedo, albedo * vec3(1.10, 1.05, .80), dry * .45);
      return tone * .5;
    }
    if (finish < 12.5) {
      // Sand: wind ripples and grains.
      float ripples = sin(p.x * 6.5 + p.z * 2.2 + petFbm(p * 1.1) * 5.);
      float grains = petNoise(p * 38.) - .5;
      albedo *= 1. + tone * .10 + ripples * .06 * petDetail(6.5) + grains * .08 * petDetail(38.);
      return ripples * .35 * petDetail(6.5);
    }
    if (finish < 13.5) {
      // Snow: soft drifts with blue shadows and glints of ice.
      float drifts = petFbm(p * 1.1);
      albedo *= mix(vec3(.84, .90, 1.), vec3(1.04), smoothstep(.25, .75, drifts));
      roughness = clamp(roughness - .08, .05, 1.);
      pattern = pow(petNoise(p * 52.), 22.) * petDetail(52.);
      return (drifts - .5) * .6;
    }
    if (finish < 14.5) {
      // Moss: cushions and clumps.
      float clumps = smoothstep(.42, .78, petNoise(p * 8.));
      albedo *= 1. + tone * .22 + (clumps - .5) * .16 * petDetail(8.);
      return tone * .6 + clumps * .25 * petDetail(8.);
    }
    if (finish < 15.5) {
      // Metal floor plates with seams that light up at night.
      vec2 q = p.xz * 1.35;
      vec2 cell = floor(q), local = fract(q);
      float edge = min(min(local.x, 1. - local.x), min(local.y, 1. - local.y));
      float seam = max(petLine(min(local.x, 1. - local.x), q.x, .02), petLine(min(local.y, 1. - local.y), q.y, .02));
      float plate = petHash(vec3(cell, 3.)) - .5;
      albedo *= (1. + plate * .14 + tone * .08) * (1. - seam * .42);
      pattern = seam;
      return -seam * .5 + smoothstep(.0, .12, edge) * .1;
    }
    if (finish < 16.5) {
      // Wooden planks with joints and grain.
      vec2 q = vec2(p.x * 1.1, p.z * 4.2);
      float row = floor(q.y);
      float shift = petHash(vec3(row, 1., 7.));
      float local = fract(q.y);
      float joint = max(petLine(min(local, 1. - local), q.y, .03), petLine(abs(fract(q.x + shift) - .5) - .47, q.x, .0));
      float grain = sin(p.x * 22. + petNoise(vec3(p.x * 2., row, 1.)) * 6.);
      albedo *= (1. + (shift - .5) * .18 + grain * .05 * petDetail(22.)) * (1. - joint * .45);
      return -joint * .5;
    }
    if (finish < 17.5) {
      // Soil and rock strata on the island's flanks.
      float strata = sin(p.y * 15. + petFbm(p * 1.4) * 4.);
      float pebbles = smoothstep(.70, .80, petNoise(p * 13.)) * petDetail(13.);
      albedo *= 1. + tone * .22 + strata * .08 * petDetail(15.) + pebbles * .18;
      return strata * .3 * petDetail(15.) + tone * .5;
    }
    // Snow-capped rock keeps its painted bands and gains texture and glints.
    float grains = petNoise(p * 16.) - .5;
    albedo *= 1. + tone * .16 + grains * .07 * petDetail(16.);
    pattern = pow(petNoise(p * 48.), 24.) * petDetail(48.) * smoothstep(.55, .8, dot(albedo, vec3(.333)));
    return tone * .8;
  }
`;

export function petSurfaces(scene, { accept = () => true, glowColor = '#9ff6ff' } = {}) {
  const textured = { value: 0 };
  const glow = { value: 0 };
  const color = { value: new THREE.Color(glowColor) };
  const occlusion = { value: 0 };
  const spheres = { value: Array.from({ length: SPHERES }, () => new THREE.Vector4()) };
  const field = { value: null };
  const fieldBounds = { value: new THREE.Vector4(0, 0, 0, 0) };
  const wet = { value: 0 };
  const push = { value: new THREE.Vector3() };
  const sway = { value: new THREE.Vector2() };
  // Each pet surface's own frame (the part it belongs to), so its pattern runs on across the
  // pieces of that part, and the species' markings (tabby stripes, gold speckles, panel seams).
  const frames = new Map();
  const transformed = new Map();
  const moved = new Set();
  const petLivery = { value: 0 };
  const patched = new Set();
  const halos = [];
  scene.traverse((node) => {
    if (!node.isMesh) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material || patched.has(material)) continue;
      patched.add(material);
      if (material.isMeshBasicMaterial && material.userData.halo) {
        halos.push({ material, opacity: material.opacity });
        continue;
      }
      if (!material.isMeshStandardMaterial || !accept(material)) continue;
      patch(material);
    }
  });

  function patch(material) {
    const finish = FINISHES[material.userData.habitatFinish] ?? 0;
    const companion = COMPANION.has(finish);
    const petBody = material.userData.petBody === true && finish !== 9;
    const critterBody = !petBody && material.userData.critterBody === true;
    const frame = { value: new THREE.Matrix4() };
    if (petBody || critterBody) frames.set(material, frame);
    const bendy = !companion && BENDY.has(finish) && material.userData.bend !== false;
    const luminous = material.userData.nightGlow ?? LUMINOUS[finish] ?? 0;
    // Companions keep a faint silhouette at night; scenery glows only where it is luminous.
    const rim = companion && finish !== 9 ? .16 : 0;
    const original = material.onBeforeCompile;
    const key = material.customProgramCacheKey;
    const originalKey = key === THREE.Material.prototype.customProgramCacheKey ? () => original.toString() : () => key.call(material);
    material.customProgramCacheKey = () => `${originalKey()}|pet-surface-5:${finish}:${luminous}:${companion}:${bendy}:${petBody}:${critterBody}`;
    material.onBeforeCompile = function (shader, renderer) {
      original.call(this, shader, renderer);
      if (!shader.fragmentShader) return;
      Object.assign(shader.uniforms, { petTextured: textured, petGlow: glow, petGlowColor: color, petOcclusion: occlusion,
        petSpheres: spheres, petField: field, petFieldBounds: fieldBounds, petWet: wet, petPush: push, petSway: sway,
        petFrame: frame, petLivery });
      const position = /* glsl */`
        vec4 petPlace = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          petPlace = instanceMatrix * petPlace;
        #endif
        petWorld = (modelMatrix * petPlace).xyz;
        petPoint = ${petBody ? '(petFrame * vec4(petWorld, 1.)).xyz * 2.4' : critterBody ? '(petFrame * vec4(petWorld, 1.)).xyz * 9.' : companion ? 'position' : 'petWorld'};`;
      // Low leaves are anchored at the root: they bend away from the pet and sway with the wind,
      // more towards the tip. Only the drawn position moves; lighting keeps the resting shape.
      const bend = /* glsl */`
        vec4 petBent = vec4(petWorld, 1.);
        float petRise = clamp(petBent.y, 0., 1.6);
        float petFlex = smoothstep(0., .45, petRise);
        vec2 petAway = petBent.xz - petPush.xy;
        float petNear = length(petAway);
        float petShove = (1. - smoothstep(.18, .74, petNear)) * petPush.z * (1. - smoothstep(.55, 1.1, petRise));
        petBent.xz += petAway / max(petNear, .001) * petShove * .13 * petFlex;
        petBent.y -= petShove * .05 * petFlex;
        float petGust = sin(petSway.x * 2.1 + petBent.x * 1.7 + petBent.z * 1.3) + .5 * sin(petSway.x * 3.7 + petBent.x * 3.1);
        petBent.x += petGust * petSway.y * .035 * petFlex;
        petBent.z += petGust * petSway.y * .012 * petFlex;
        vec4 mvPosition = viewMatrix * petBent;
        gl_Position = projectionMatrix * mvPosition;`;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 petPoint;\nvarying vec3 petWorld;\nuniform vec3 petPush;\nuniform vec2 petSway;\nuniform mat4 petFrame;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${position}`);
      if (bendy) shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', bend);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`)
        .replace('#include <color_fragment>', /* glsl */`
          #include <color_fragment>
          float petPattern = 0.;
          float petHeight = 0.;
          float petRoughness = 0.;
          if (petTextured > 0. || ${luminous.toFixed(2)} > 0. || ${finish} == 13 || ${finish} == 18) {
            vec3 petAlbedo = diffuseColor.rgb;
            petHeight = petSurface(petPoint, ${finish.toFixed(1)}, petAlbedo, petRoughness, petPattern);
            diffuseColor.rgb = mix(diffuseColor.rgb, petAlbedo, petTextured);
            petHeight *= petTextured;
          }
          ${petBody ? /* glsl */`
          // The species' markings belong to the pet whether or not surface textures are on.
          if (petLivery > .5 && petLivery < 1.5 && ${finish} == 1) {
            float tabby = smoothstep(.52, .78, sin(petPoint.y * 9. + sin(petPoint.x * 3.1 + petPoint.z * 2.) * 1.6));
            diffuseColor.rgb *= 1. - .34 * tabby * smoothstep(-.2, .4, petPoint.y);
          } else if (petLivery > 1.5 && petLivery < 2.5 && ${finish} == 3) {
            vec3 cell = floor(petPoint * 5.);
            float speck = step(.72, petHash(cell)) * (1. - smoothstep(.12, .2, length(fract(petPoint * 5.) - .5)));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.98, .80, .42), speck * .85);
          } else if (petLivery > 2.5 && ${finish} == 4) {
            vec3 q = petPoint * vec3(2.2, 3., 2.2);
            float seam = max(petLine(abs(fract(q.y) - .5) - .47, q.y, .0), petLine(abs(fract(q.x + .5 * floor(q.y)) - .5) - .48, q.x, .0));
            float rivet = 1. - smoothstep(.04, .07, length(fract(q.xy + .5) - .5));
            diffuseColor.rgb *= 1. - .22 * seam - .12 * rivet;
          }` : ''}
        `)
        .replace('#include <roughnessmap_fragment>', /* glsl */`
          #include <roughnessmap_fragment>
          roughnessFactor = clamp(roughnessFactor + petRoughness * petTextured, .04, 1.);
        `)
        .replace('#include <normal_fragment_maps>', /* glsl */`
          #include <normal_fragment_maps>
          if (petTextured > 0.) {
            // Broad relief only: its screen derivatives stay smooth at any size.
            vec3 petDx = dFdx(-vViewPosition), petDy = dFdy(-vViewPosition);
            vec3 petRx = cross(petDy, normal), petRy = cross(normal, petDx);
            float petDet = dot(petDx, petRx);
            normal = normalize(normal * max(abs(petDet), .0000001)
              - sign(petDet) * (dFdx(petHeight) * petRx + dFdy(petHeight) * petRy) * .045);
          }
          ${companion ? '' : /* glsl */`
          if (petWet > 0.) {
            // Rain darkens the scenery and leaves level surfaces glossy enough to mirror the sky.
            float petLevel = smoothstep(.25, .92, inverseTransformDirection(normal, viewMatrix).y);
            diffuseColor.rgb *= 1. - .24 * petWet * (.45 + .55 * petLevel);
            roughnessFactor = mix(roughnessFactor, max(.08, roughnessFactor * .32), petWet * petLevel);
          }`}
        `)
        .replace('#include <aomap_fragment>', /* glsl */`
          #include <aomap_fragment>
          if (petOcclusion > 0.) {
            float petShade = mix(1., petAmbientOcclusion(petWorld, inverseTransformDirection(normal, viewMatrix)), petOcclusion);
            reflectedLight.indirectDiffuse *= petShade;
            reflectedLight.indirectSpecular *= mix(1., petShade, .85);
            reflectedLight.directDiffuse *= mix(1., petShade, .28);
          }
        `)
        .replace('#include <emissivemap_fragment>', /* glsl */`
          #include <emissivemap_fragment>
          ${finish === 13 || finish === 18 ? 'totalEmissiveRadiance += vec3(.85, .95, 1.) * petPattern * petTextured * (.35 + .65 * petGlow);' : ''}
          if (petGlow > 0.) {
            vec3 petOwn = sqrt(max(diffuseColor.rgb, vec3(0.)));
            ${luminous > 0 ? /* glsl */`
              float petLight = ${luminous.toFixed(2)} * (${finish === 15 || finish === 7 ? 'petPattern' : '(.72 + .28 * petPattern)'});
              totalEmissiveRadiance += mix(petGlowColor, petOwn, .62) * petGlow * petLight;` : ''}
            ${rim > 0 ? /* glsl */`
              float petRim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.6);
              totalEmissiveRadiance += mix(petGlowColor, petOwn, .5) * petGlow * ${rim.toFixed(2)} * petRim;` : ''}
          }
        `);
    };
    material.needsUpdate = true;
  }

  return {
    spheres: spheres.value,
    setTextures(enabled) { textured.value = enabled ? 1 : 0; },
    setOcclusion(value) { occlusion.value = Math.max(0, Math.min(1, value)); },
    setOcclusionField(texture, { minX, maxX, minZ, maxZ }) {
      field.value = texture;
      fieldBounds.value.set(minX, minZ, 1 / (maxX - minX), 1 / (maxZ - minZ));
    },
    setWet(value) { wet.value = Math.max(0, Math.min(1, value)); },
    // Where the pet brushes the plants (strength 0 leaves them alone) and the wind that sways them.
    setPlants(x, z, strength, time, wind) {
      push.value.set(x, z, strength);
      sway.value.set(time, wind);
    },
    setGlow(value) {
      glow.value = Math.max(0, Math.min(1, value));
      for (const halo of halos) halo.material.opacity = Math.min(1, halo.opacity * (1 + glow.value * 1.25));
    },
    setGlowColor(value) { color.value.set(value); },
    setPet(parts, livery) {
      moved.clear();
      transformed.clear();
      for (const part of parts) {
        const target = frames.get(part.material);
        if (!target) continue;
        // The companion's world matrices are already current for occlusion. Wildlife
        // is updated separately, after each animal finishes its own movement.
        if (part.root && !moved.has(part.root)) { part.root.updateMatrixWorld(true); moved.add(part.root); }
        const joint = transformed.get(part.frame);
        if (joint) {
          target.value.copy(joint);
          continue;
        }
        if (part.root) part.rest ??= new THREE.Matrix4().copy(part.root.matrixWorld).invert().multiply(part.frame.matrixWorld);
        target.value.copy(part.frame.matrixWorld).invert();
        if (part.rest) target.value.premultiply(part.rest);
        transformed.set(part.frame, target.value);
      }
      petLivery.value = livery;
    },
  };
}
