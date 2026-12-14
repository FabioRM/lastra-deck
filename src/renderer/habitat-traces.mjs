import * as THREE from '../../node_modules/three/build/three.module.js';

// What the animals leave on the ground. Feet press prints into sand, soil and mud, snakes draw grooves
// (a sidewinder's lie across its path, as in the desert), hoppers land with both feet together and kick
// up a puff of dust, and fast runners raise a little. Leaf litter keeps faint prints for a few seconds.
// Animals on branches, rocks or in the water leave nothing. A fiddler crab feeding on the emerged bank
// sifts the mud and leaves little balls of it round itself.
// Prints are a translucent shade, so they darken whatever the ground looks like with or without textures.
export const TRACE_GROUNDS = Object.freeze({
  terrarium: { print: '#140e07', dust: '#e2c69a', strength: .5, fade: 12 },
  alien: { print: '#120a14', dust: '#a98ea6', strength: .46, fade: 9 },
  paludarium: { print: '#0d0c06', dust: null, strength: .44, fade: 8 },
  vivarium: { print: '#0b0c06', dust: null, strength: .3, fade: 4.5 },
  rainforest: { print: '#0b0c06', dust: null, strength: .3, fade: 4.5 },
});
const LEGGED = new Set(['walk', 'amble', 'scurry', 'wade']);
const PELLETS = new Set(['fiddlerCrab']);
// Kinds of mark: an oval print, a groove, slime, a ball of sifted mud.
export const TRACE_KINDS = Object.freeze({ print: 0, groove: 1, slime: 2, pellet: 3 });

// Feet that touched down between two readings of the gait phase: two footfalls per stride cycle, left and right in turn.
export function footfallsBetween(previousBeat, beat) {
  if (!Number.isFinite(previousBeat) || !Number.isFinite(beat) || beat <= previousBeat) return [];
  const from = Math.floor(previousBeat / Math.PI);
  const to = Math.min(Math.floor(beat / Math.PI), from + 3);
  const falls = [];
  for (let step = from + 1; step <= to; step++) falls.push(step % 2 ? -1 : 1);
  return falls;
}

// How an animal marks the ground, or null if it leaves no trace where it is now.
export function traceStyle(a) {
  if (!a.visible || a.flies || a.swims || a.onSupport || a.rockHop || a.bath?.offGround || (a.immersion ?? 0) > .2) return null;
  // A snail leaves a glistening trail of slime, not footprints.
  if (a.info.form === 'snail') return 'slime';
  if (a.info.id === 'sandSkink' && a.buried > .08) return 'groove';
  if (a.info.movement === 'slither') return a.sidewinding ? 'sidewind' : 'groove';
  if (a.hops) return 'hop';
  return LEGGED.has(a.info.movement) || a.info.movement === 'creep' ? 'feet' : null;
}

function traceMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { traceColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */`
      varying vec2 traceUv;
      varying vec2 traceState;
      void main() {
        traceUv = uv;
        traceState = vec2(instanceColor.r, instanceColor.g);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 traceColor;
      varying vec2 traceUv;
      varying vec2 traceState;
      void main() {
        vec2 p = traceUv - .5;
        // An oval print for feet, a soft groove for a body dragged along the sand, a round ball of mud.
        bool pellet = traceState.y > 2.5;
        float mask = traceState.y < .5 ? 1. - smoothstep(.26, .5, length(p * vec2(1., 1.45)))
          : pellet ? 1. - smoothstep(.32, .5, length(p))
          : (1. - smoothstep(.3, .5, abs(p.x))) * (1. - smoothstep(.1, .5, abs(p.y)));
        if (mask * traceState.x < .004) discard;
        // Slime glistens pale instead of darkening the ground; a mud ball is the paler colour of drying mud.
        bool slime = traceState.y > 1.5 && !pellet;
        vec3 ink = slime ? vec3(.80, .86, .78) : pellet ? vec3(.46, .39, .29) : traceColor;
        gl_FragColor = vec4(ink, min(1., mask * traceState.x * (slime ? .7 : pellet ? 1.8 : 1.)));
        #include <colorspace_fragment>
      }`,
  });
}

function dustMaterial(color, spray) {
  return new THREE.ShaderMaterial({
    defines: spray ? { WATER_SPRAY: 1 } : {},
    transparent: true, depthWrite: false,
    uniforms: { dustTime: { value: 0 }, dustColor: { value: new THREE.Color(color) }, dustScale: { value: 900 } },
    vertexShader: /* glsl */`
      uniform float dustTime, dustScale;
      attribute vec2 born;
      varying float dustAlpha;
      void main() {
        float age = dustTime - born.x;
        #ifdef WATER_SPRAY
        float life = clamp(age / .39, 0., 1.);
        vec3 p = position + vec3(0., .02 + 4. * life * (1. - life) * born.y, 0.);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = dustScale * (.038 + born.y * .06) / max(.5, -view.z);
        dustAlpha = age < 0. ? 0. : .87 * (1. - life * life);
        #else
        float life = clamp(age / .8, 0., 1.);
        vec3 p = position + vec3(0., .05 + life * .25 * born.y, 0.);
        vec4 view = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * view;
        gl_PointSize = dustScale * born.y * (.10 + .30 * life) / max(.5, -view.z);
        dustAlpha = age < 0. || age > .8 ? 0. : (1. - life) * min(1., age * 14.) * .55;
        #endif
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 dustColor;
      varying float dustAlpha;
      void main() {
        float d = length(gl_PointCoord - .5);
        if (dustAlpha <= 0. || d > .5) discard;
        gl_FragColor = vec4(dustColor, dustAlpha * (1. - smoothstep(.15, .5, d)));
        #include <colorspace_fragment>
      }`,
  });
}

export function makeHabitatTraces(scene, resources, { habitat, floorAt, quality = 'balanced', waterLevel }) {
  const ground = TRACE_GROUNDS[habitat];
  if (!ground) return { update() {}, setScale() {} };
  const total = quality === 'eco' ? 120 : quality === 'high' ? 320 : 220;
  const geometry = resources.keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const prints = new THREE.InstancedMesh(geometry, resources.keep(traceMaterial(ground.print)), total);
  prints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  prints.frustumCulled = false;
  prints.renderOrder = 1;
  const slots = [];
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let index = 0; index < total; index++) {
    prints.setMatrixAt(index, hidden);
    prints.setColorAt(index, new THREE.Color(0, 0, 0));
    slots.push({ at: -Infinity, kind: 0 });
  }
  scene.add(prints);
  let dust = null;
  const puffs = [];
  let sprayUntil = -Infinity;
  let pixelScale = 900;
  function makeParticles(spray) {
    const count = 48;
    const dustGeometry = resources.keep(new THREE.BufferGeometry());
    dustGeometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
    dustGeometry.setAttribute('born', new THREE.Float32BufferAttribute(new Float32Array(count * 2).fill(-99), 2));
    dust = new THREE.Points(dustGeometry, resources.keep(dustMaterial(spray ? '#bdebf4' : ground.dust, spray)));
    dust.material.uniforms.dustScale.value = pixelScale;
    dust.frustumCulled = false;
    dust.renderOrder = 2;
    scene.add(dust);
    for (let index = 0; index < count; index++) puffs.push(index);
  }
  if (ground.dust) makeParticles(false);
  const pose = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const tilt = new THREE.Quaternion();
  const turn = new THREE.Quaternion();
  const fade = new THREE.Color();
  let next = 0;
  let nextPuff = 0;

  function press(time, x, z, yaw, width, length, kind) {
    // Nothing is printed under water: waders and crabs mark only the emerged bank.
    if (waterLevel !== undefined && floorAt(x, z) < waterLevel - .01) return;
    const slot = slots[next];
    const index = next;
    next = (next + 1) % total;
    const e = .12;
    const y = floorAt(x, z);
    normal.set(floorAt(x - e, z) - floorAt(x + e, z), 2 * e, floorAt(x, z - e) - floorAt(x, z + e)).normalize();
    tilt.setFromUnitVectors(up, normal);
    turn.setFromAxisAngle(up, yaw);
    pose.quaternion.copy(tilt).multiply(turn);
    pose.position.set(x, y + .014, z);
    pose.scale.set(length, 1, width);
    pose.updateMatrix();
    prints.setMatrixAt(index, pose.matrix);
    Object.assign(slot, { at: time, kind });
  }

  function kick(time, x, z, size, count, surface) {
    if (surface === undefined && !ground.dust) return;
    if (!dust) return;
    const position = dust.geometry.getAttribute('position');
    const born = dust.geometry.getAttribute('born');
    for (let index = 0; index < count; index++) {
      const slot = puffs[nextPuff];
      nextPuff = (nextPuff + 1) % puffs.length;
      const angle = index * 2.39996 + time * 3;
      const reach = size * (.25 + .2 * (index % 3));
      position.setXYZ(slot, x + Math.cos(angle) * reach, surface ?? floorAt(x, z), z + Math.sin(angle) * reach);
      born.setXY(slot, time + index * .02, size * (.8 + .25 * (index % 2)));
    }
    position.needsUpdate = true;
    born.needsUpdate = true;
  }

  function update(actors, time) {
    for (const a of actors) {
      const at = a.renderPosition;
      if (!at) continue;
      const style = traceStyle(a);
      const yaw = a.heading + (a.facingOffset ?? 0);
      // Gaits that tick over in place leave prints only while the animal actually covers ground.
      const moved = Math.hypot(at.x - (a.traceX ?? at.x), at.z - (a.traceZ ?? at.z)) > .002;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      // Reuse a single particle buffer for the pool. Dry forest scenes need no extra draw call.
      const bath = a.bath;
      if (habitat === 'rainforest' && a.visible && bath?.rippleAt && bath.sprayed !== bath.rippleAt) {
        bath.sprayed = bath.rippleAt;
        if (!dust) makeParticles(true);
        kick(time, at.x, at.z, bath.mode === 'dive' ? .48 : .28, bath.mode === 'dive' ? 9 : 5, bath.centre.y);
        sprayUntil = time + .6;
      }
      if (a.info.id === 'agouti' && a.visible && a.restFor === 'fruit' && a.rest > 0 && a.gesture?.name === 'dig') {
        // The last strokes push loose soil back from both sides over the buried fruit.
        const progress = (time - a.gesture.start) / a.gesture.length;
        if (progress > .55 && progress < 1 && time >= (a.coverAt ?? 0)) {
          a.coverAt = time + .14;
          const reach = a.front * .8, width = (1 - progress) * a.halfZ * 2;
          for (const side of [-1, 1]) {
            press(time, at.x + c * reach + side * s * width, at.z - s * reach + side * c * width,
              yaw, .085 * a.scale, .11 * a.scale, TRACE_KINDS.pellet);
          }
        }
      }
      if (style === 'feet' && moved) {
        for (const side of footfallsBetween(a.traceBeat, a.beat)) {
          const lateral = side * a.halfZ * .5, forward = side * a.halfX * .18;
          const snowshoe = a.info.id === 'iceStilt';
          press(time, at.x + c * forward + s * lateral, at.z - s * forward + c * lateral, yaw,
            (snowshoe ? .22 : .085) * a.scale, (snowshoe ? .28 : .11) * a.scale, 0);
          if (ground.dust && a.velocity > 1.1 * a.scale) kick(time, at.x, at.z, .18 * a.scale, 2);
        }
      } else if (style === 'groove' || style === 'sidewind') {
        a.traceDistance = (a.traceDistance ?? 0) + Math.hypot(at.x - (a.traceX ?? at.x), at.z - (a.traceZ ?? at.z));
        const spacing = (style === 'sidewind' ? .30 : .14) * a.scale;
        if (a.traceDistance >= spacing) {
          a.traceDistance %= spacing;
          if (a.info.id === 'sandSkink') {
            for (const side of [-1, 1]) kick(time, at.x + side * s * a.halfZ, at.z + side * c * a.halfZ, .13 * a.scale, 1);
          }
          press(time, at.x, at.z, yaw, .075 * a.scale, (style === 'sidewind' ? .5 : .24) * a.scale, 1);
        }
      } else if (style === 'slime') {
        a.traceDistance = (a.traceDistance ?? 0) + Math.hypot(at.x - (a.traceX ?? at.x), at.z - (a.traceZ ?? at.z));
        const spacing = .07 * a.scale;
        if (a.traceDistance >= spacing) {
          a.traceDistance %= spacing;
          press(time, at.x - c * a.halfX * .4, at.z + s * a.halfX * .4, yaw, .06 * a.scale, .14 * a.scale, 2);
        }
      }
      if (PELLETS.has(a.info.id) && style === 'feet' && (a.velocity ?? 0) < .05 && time >= (a.pelletAt ?? 0)) {
        // Resting on the bank it feeds, and every half second a ball of sifted mud drops beside it.
        a.pelletAt = time + .55;
        a.pellets = (a.pellets ?? 0) + 1;
        const angle = a.pellets * 2.39996, reach = a.halfX * (.85 + .2 * (a.pellets % 3));
        press(time, at.x + Math.cos(angle) * reach, at.z + Math.sin(angle) * reach, angle, .045 * a.scale, .045 * a.scale,
          TRACE_KINDS.pellet);
      }
      if (style === 'hop') {
        // Landing: the jump phase returns to rest.
        if ((a.traceJump ?? 1) < 1 && (a.jumpPhase ?? 1) >= 1) {
          for (const side of [-1, 1]) {
            const lateral = side * a.halfZ * .32;
            press(time, at.x + s * lateral, at.z + c * lateral, yaw, .08 * a.scale, .13 * a.scale, 0);
          }
          kick(time, at.x, at.z, .3 * a.scale, 6);
        }
      }
      a.traceBeat = a.beat;
      a.traceJump = a.jumpPhase;
      a.traceX = at.x;
      a.traceZ = at.z;
    }
    slots.forEach((slot, index) => {
      const age = time - slot.at;
      const alive = age >= 0 && age < ground.fade;
      const strength = alive ? ground.strength * (1 - THREE.MathUtils.smoothstep(age, ground.fade * .5, ground.fade)) : 0;
      prints.setColorAt(index, fade.setRGB(strength, slot.kind, 0));
    });
    prints.instanceMatrix.needsUpdate = true;
    prints.instanceColor.needsUpdate = true;
    if (dust) {
      dust.visible = Boolean(ground.dust) || time < sprayUntil;
      dust.material.uniforms.dustTime.value = time;
    }
  }

  function setScale(pixelsHigh) {
    pixelScale = pixelsHigh;
    if (dust) dust.material.uniforms.dustScale.value = pixelsHigh;
  }

  return { update, setScale };
}
