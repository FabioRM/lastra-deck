import * as THREE from '../../node_modules/three/build/three.module.js';

// Procedural surfaces for the pet scene: fur, plumage, skin and brushed metal on the
// companion, and stone, bark, leaves, crystal and soil on the island. Patterns are
// computed in object space, so they follow each part as it moves and scale with it.
// The same patch adds the night glow: a soft rim on every surface, eyeshine, and
// light caught in crystals and leaf veins.

const FINISHES = { coat: 1, feather: 2, skin: 3, brushed: 4, leaf: 5, wood: 6, crystal: 7, stone: 8, grain: 8, sediment: 8, eye: 9, canopy: 10 };
// Relief contrast and bump depth for each finish.
const DEPTH = { 1: [.26, .55], 2: [.40, .7], 3: [.34, .55], 4: [.20, .35], 5: [.40, .45], 6: [.46, .8], 7: [.26, .3], 8: [.40, .7], 9: [0, 0], 10: [.44, .65] };
// Night emission: base glow and rim weight.
const GLOW = { 1: [.0, .85], 2: [.0, .8], 3: [.06, .85], 4: [.12, .75], 5: [.16, .26], 6: [.0, .14], 7: [.6, .5], 8: [.012, .12], 9: [.2, 0], 10: [.07, .22] };

const SURFACE_GLSL = /* glsl */`
  varying vec3 petPoint;
  uniform float petTextured;
  uniform float petGlow;
  uniform vec3 petGlowColor;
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
  float petRelief(vec3 p, float finish) {
    if (finish < 1.5) {
      // Fur: soft tufts with strands combed downwards; tips catch the light.
      float tufts = petNoise(p * 4.2);
      vec3 comb = p * vec3(15., 3.2, 15.) + vec3(tufts * 2.4, 0., tufts * 1.7);
      float strands = smoothstep(.15, .95, petNoise(comb));
      float under = petNoise(p * vec3(30., 6., 30.) + 3.);
      return .52 * strands + .14 * under + .34 * tufts - .5;
    }
    if (finish < 2.5) {
      // Plumage: overlapping rounded feathers in offset rows with barbs.
      vec2 g = vec2(atan(p.z, p.x) * 3.2, p.y * 9.);
      g.x += floor(g.y) * .5;
      vec2 cell = fract(g) - vec2(.5, .05);
      float edge = smoothstep(.30, .56, length(cell * vec2(1., 1.25)));
      float barbs = .5 + .5 * sin((cell.x * 40. + cell.y * 9.));
      return .34 - .62 * edge + .10 * barbs - .08;
    }
    if (finish < 3.5) {
      // Moist skin: mottling with small rounded tubercles and freckles.
      float mottle = petNoise(p * 9.);
      float bumps = petNoise(p * 30.);
      float freckles = smoothstep(.72, .86, petNoise(p * 17. + 4.));
      return .42 * mottle + .34 * bumps - .30 * freckles - .38;
    }
    if (finish < 4.5) {
      // Brushed panels with seams and fine machining marks.
      float streaks = petNoise(p * vec3(2.5, 110., 2.5));
      float seam = 1. - smoothstep(.0, .035, abs(fract(p.y * 2.6 + .5) - .5));
      return .3 * streaks - .55 * seam - .1;
    }
    if (finish < 5.5) {
      // Leaves: midrib and paired veins over a soft lamina.
      float midrib = 1. - smoothstep(.0, .06, abs(p.x));
      float veins = smoothstep(.75, .97, abs(sin(p.y * 14. + abs(p.x) * 9.)));
      return .3 * midrib + .28 * veins + .2 * petNoise(p * 12.) - .35;
    }
    if (finish < 6.5) {
      // Bark: long furrows broken by plates.
      float furrows = abs(sin(atan(p.z, p.x) * 9. + petNoise(p * vec3(3., 1., 3.)) * 4.));
      float plates = petNoise(p * vec3(5., 15., 5.));
      return .55 * smoothstep(.15, .9, furrows) + .3 * plates - .5;
    }
    if (finish < 7.5) {
      // Crystal: growth striations and a few internal fractures.
      float bands = .5 + .5 * sin(p.y * 46. + petNoise(p * 3.) * 3.);
      return .3 * bands + .2 * petNoise(p * 8.) - .3;
    }
    if (finish < 8.5) {
      // Rock and soil: grains, pits and branching cracks.
      float grains = petNoise(p * 26.);
      float pits = smoothstep(.70, .88, petNoise(p * 13. + 7.));
      float crack = 1. - smoothstep(.0, .05, abs(petNoise(p * 4.5) - .5));
      return .45 * grains + .25 * petNoise(p * 5.) - .35 * pits - .5 * crack - .2;
    }
    if (finish > 9.5) {
      // Canopy: overlapping clusters of leaves with darker gaps between them.
      float clusters = smoothstep(.38, .78, petNoise(p * vec3(9., 13., 9.)));
      float leaves = petNoise(p * 26.);
      return .5 * clusters + .28 * leaves - .45;
    }
    return 0.;
  }
`;

export function petSurfaces(scene, { accept = () => true, glowColor = '#9ff6ff' } = {}) {
  const textured = { value: 0 };
  const glow = { value: 0 };
  const color = { value: new THREE.Color(glowColor) };
  const patched = new Set();
  scene.traverse((node) => {
    if (!node.isMesh) return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!material?.isMeshStandardMaterial || patched.has(material) || !accept(material)) continue;
      const finish = FINISHES[material.userData.habitatFinish] ?? 8;
      if (!finish) continue;
      patched.add(material);
      const [contrast, bump] = DEPTH[finish];
      const [base, rim] = GLOW[finish];
      const original = material.onBeforeCompile;
      const key = material.customProgramCacheKey;
      const originalKey = key === THREE.Material.prototype.customProgramCacheKey ? () => original.toString() : () => key.call(material);
      material.customProgramCacheKey = () => `${originalKey()}|pet-surface:${finish}`;
      material.onBeforeCompile = function (shader, renderer) {
        original.call(this, shader, renderer);
        if (!shader.fragmentShader) return;
        Object.assign(shader.uniforms, { petTextured: textured, petGlow: glow, petGlowColor: color });
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 petPoint;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\npetPoint = position;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${SURFACE_GLSL}`)
          .replace('#include <color_fragment>', /* glsl */`
            #include <color_fragment>
            float petHeight = petTextured > 0. ? petTextured * petRelief(petPoint, ${finish.toFixed(1)}) : 0.;
            // Fade the finest relief where a part is tiny on screen instead of letting it shimmer.
            float petDetail = 1. - smoothstep(.45, 1.6, length(fwidth(petPoint)) * 34.);
            petHeight *= mix(.45, 1., petDetail);
            diffuseColor.rgb *= 1. + petHeight * ${contrast.toFixed(2)};
          `)
          .replace('#include <roughnessmap_fragment>', /* glsl */`
            #include <roughnessmap_fragment>
            roughnessFactor = clamp(roughnessFactor - petHeight * .22, .04, 1.);
          `)
          .replace('#include <normal_fragment_maps>', /* glsl */`
            #include <normal_fragment_maps>
            if (petTextured > 0. && ${bump.toFixed(2)} > 0.) {
              vec3 petDx = dFdx(-vViewPosition), petDy = dFdy(-vViewPosition);
              vec3 petRx = cross(petDy, normal), petRy = cross(normal, petDx);
              float petDet = dot(petDx, petRx);
              normal = normalize(normal * max(abs(petDet), .0000001)
                - sign(petDet) * (dFdx(petHeight) * petRx + dFdy(petHeight) * petRy) * ${bump.toFixed(2)} * .08);
            }
          `)
          .replace('#include <emissivemap_fragment>', /* glsl */`
            #include <emissivemap_fragment>
            if (petGlow > 0.) {
              float petRim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.3);
              vec3 petTint = mix(petGlowColor, sqrt(max(diffuseColor.rgb, vec3(0.))), .35);
              totalEmissiveRadiance += petTint * petGlow * (${base.toFixed(3)} * (.75 + .5 * max(petHeight, 0.)) + ${rim.toFixed(3)} * petRim);
            }
          `);
      };
      material.needsUpdate = true;
    }
  });
  return {
    setTextures(enabled) { textured.value = enabled ? 1 : 0; },
    setGlow(value) { glow.value = Math.max(0, Math.min(1.5, value)); },
    setGlowColor(value) { color.value.set(value); },
  };
}
