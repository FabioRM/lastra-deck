import { aquariumHosts, TANK_OFFERS } from './habitat-offers.mjs';
import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeContactShadows } from './habitat-contact-shadows.mjs';
import { aquariumResources, seededRandom } from './aquarium-materials.mjs';
import { makeAquariumBloom } from './aquarium-bloom.mjs';
import { makeTankGlass, makeWaterBackdrop, makeWaterParticles, makeWaterSurface, WATERS } from './aquarium-water.mjs';
import { floorAt, makeHabitat } from './aquarium-habitat.mjs';
import { sceneSurfaceTextures } from './habitat-surface-tiles.mjs';
import { aquariumGarden } from './habitat-scenery.mjs';
import { makeFish } from './aquarium-fish.mjs';
import { makeInhabitants } from './aquarium-inhabitants.mjs';
import { createFoodSimulation, makeFood } from './aquarium-feeding.mjs';
import { makeDecorations } from './aquarium-decorations.mjs';
import { loadAquariumTextures, loadBoulderGeometry } from './aquarium-textures.mjs';
import { configureSampling, habitatTextureSwitch } from './habitat-texture-switch.mjs';
import { movingHabitatLights } from './habitat-local-light.mjs';
import { habitatShadows } from './habitat-shadows.mjs';
import { habitatSkylight } from './habitat-skylight.mjs';
import { makeTurtles } from './aquarium-turtles.mjs';
import { aquariumObstacles } from './aquarium-obstacles.mjs';
import { habitatPlacement, habitatViewport } from './habitat-viewport.mjs';
import { makeSandPuffs } from './aquarium-sand-puffs.mjs';
import { biteUniform, makeGrazingBites } from './aquarium-grazing.mjs';
import { faunaBatchLayers } from './aquarium-batches.mjs';
// Exported with viewMiddle for the headless motion audit (scripts/aquarium-motion-audit.mjs), which
// rebuilds this tank and its camera without a renderer.
export const CURRENTS = { calm: .21, gentle: .74, strong: 1.48 };
const LIGHT_TONES = { neutral: '#d9fcff', warm: '#ffdcac', blue: '#91c7ff' };
export const DEPTHS = { shallow: { lens: 33, eye: 4.1, aim: 3.05, waterline: 6.8 },
  standard: { lens: 35, eye: 3.82, aim: 3.18, waterline: 7.25 },
  deep: { lens: 39, eye: 4.03, aim: 3.31, waterline: 8.15 } };
export const EYE_Z = 17.5;

function fitSunShadow(light, width) {
  light.shadow.radius = 2.6;
  light.shadow.normalBias = .055;
  light.shadow.bias = -.0005;
  const camera = light.shadow.camera;
  Object.assign(camera, { left: -width*1.44, right: width*1.44, top: 34, bottom: -25, near: .25, far: 105 });
  camera.updateProjectionMatrix();
}

// The middle of the view across the tank at a depth, at mid-water. The camera stands right of the tank's
// centre line, looks a little across it and sways, and its wide lens magnifies that turn at the sides,
// so the sides of the view are not at ±visibleWidth: the left one lies inside it and the right one beyond.
export function viewMiddle(camera, level) {
  const top = new THREE.Vector3(), bottom = new THREE.Vector3();
  const left = new THREE.Vector3(), right = new THREE.Vector3();
  function side(x, normal) {
    top.set(x,1,.5).unproject(camera).sub(camera.position);
    bottom.set(x,-1,.5).unproject(camera).sub(camera.position);
    return normal.crossVectors(top,bottom);
  }
  // Where the plane through the eye and one side of the screen crosses mid-water at this depth.
  function edge(normal, z) {
    const eye = camera.position;
    return eye.x - (normal.y*(level-eye.y) + normal.z*(z-eye.z))/normal.x;
  }
  function update() {
    camera.updateMatrixWorld();
    side(-1,left);
    side(1,right);
  }
  update();
  return { update, at: z => (edge(left,z)+edge(right,z))*.5 };
}

function surfaceRipple(scene, resources) {
  const strength = { value: 0 };
  const geometry = resources.keep(new THREE.PlaneGeometry(6.4, 6.4));
  const material = resources.keep(new THREE.ShaderMaterial({
    uniforms: { strength }, transparent: true, depthWrite: false, depthTest: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      uniform float strength;
      void main() {
        vec2 pulse=(vUv-.5)*2.;
        float r=length(pulse);
        float seat=.24+(1.-strength)*.64;
        float wave=exp(-pow((r-seat)*36.,2.)) + .36*exp(-pow((r-seat*.70)*40.,2.));
        float arc=.4+.6*sin(atan(pulse.y,pulse.x)+1.3)*.5;
        gl_FragColor=vec4(.50,.82,1.,wave*strength*.20*arc);
      }
    `,
  }));
  const ripple = new THREE.Mesh(geometry,material);
  ripple.visible = false;
  ripple.renderOrder = 30;
  scene.add(ripple);
  return { ripple, strength };
}

export async function createAquarium(canvas, settings, isCurrent = () => true, { editable = false } = {}) {
  const resources = aquariumResources();
  const textures = { boulderGeometry: await loadBoulderGeometry(resources) };
  if (!isCurrent()) {
    resources.dispose();
    return null;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'low-power', alpha: false });
    return buildAquarium(canvas,renderer,settings,resources,textures,editable);
  } catch (error) {
    renderer?.dispose();
    resources.dispose();
    throw error;
  }
}

function buildAquarium(canvas, renderer, settings, resources, textures, editable) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.10;
  const scene = new THREE.Scene();
  const flow = CURRENTS[settings.current];
  const depth = DEPTHS[settings.depth];
  // Realistic light keeps only a faint fluorescence of the neon colony and fish markings; living lights stay lit.
  const realistic = settings.lightStyle === 'realistic';
  const uniforms = { tankTime: { value: 0 }, tankLight: { value: .76 }, tankNight: { value: 0 }, tankFlow: { value: flow },
    tankNeon: { value: realistic ? .16 : 1 },
    tankDisturbance: { value: new THREE.Vector4(0,0,0,-10) },
    tankContacts: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0,-100,0,0)) }, tankBites: biteUniform(),
    tankRockMap: { value: textures.rock }, tankSandMap: { value: textures.sand }, surfaceHeight: { value: depth.waterline },
    // The animals' micro-detail (organic grain, growth lines, fine flecks) follows the textures switch.
    tankTextured: { value: settings.texturesEnabled === false ? 0 : 1 } };
  const daylight = new THREE.Color(LIGHT_TONES[settings.lightTone]), moonlight = new THREE.Color('#b1d2f7'), evening = new THREE.Color('#ffd29b');
  const dayFloor = new THREE.Color('#92c2c6'), nightFloor = new THREE.Color('#7299b6');
  const water = WATERS[settings.water];
  habitatSkylight(scene,renderer,resources,'#8fbac3',water.deep,.05);
  const dayFog = new THREE.Color(water.deep), darkFog = new THREE.Color(water.dark).lerp(dayFog,.32);
  const reefFog = new THREE.Color('#102344'), reefMoon = new THREE.Color('#7caee7'), reefRim = new THREE.Color('#7770ff');
  const dayRim = new THREE.Color('#319eb7');
  const bloom = makeAquariumBloom(renderer,resources,settings.quality);
  const backdrop = makeWaterBackdrop(scene,resources,uniforms,water);
  makeTankGlass(scene, resources, uniforms, settings.tank);
  makeWaterSurface(scene,resources,uniforms,depth.waterline);
  scene.fog = new THREE.FogExp2(dayFog,water.fog);
  const sky = new THREE.HemisphereLight('#d5f4ee','#607480',1.29);
  const sun=new THREE.DirectionalLight('#e5ffff',1.89);
  const rim=new THREE.DirectionalLight('#319eb7',.45);
  sun.position.set(-14.3,26.0,5.6);
  sun.target.position.set(2.0,0,-7.0);
  rim.position.set(5.1,3.0,-9.2);
  scene.add(sky,sun,sun.target,rim);

  const ratio = Math.max(1,canvas.clientWidth) / Math.max(1,canvas.clientHeight);
  const camera = new THREE.PerspectiveCamera(depth.lens,ratio,.12,110);
  camera.position.set(.22,depth.eye,EYE_Z);
  const target = new THREE.Vector3(.50,depth.aim,-5.2);
  camera.lookAt(target);
  const slope = Math.tan(THREE.MathUtils.degToRad(depth.lens / 2)) * ratio;
  const visibleWidth = (z) => Math.max(.7,(EYE_Z-z)*slope);
  const middle = viewMiddle(camera,depth.waterline*.5);
  const width = visibleWidth(0);
  const parallax = Math.min(.74,width*.052);
  fitSunShadow(sun,width);
  let appearance = settings;
  const smart = () => appearance.smartAnimals;
  const obstacles = aquariumObstacles();
  const firstScenery=scene.children.length;
  const scenerySettings = settings.plantsOnly ? { ...settings, plants: Math.min(100, settings.botanicalPlants),
    rocks: Math.min(100, settings.botanicalRocks), coralDensity: 0, spongeDensity: 0, algaeDensity: 0 } : settings;
  const {banks: habitat, sources} = makeHabitat(scene,resources,uniforms,scenerySettings,seededRandom(settings.seed),visibleWidth,textures,obstacles);
  const gardenTextures=aquariumGarden(scene,resources,settings,visibleWidth,floorAt,depth.waterline,uniforms);
  const { vents, nodes: decorations } = makeDecorations(scene,resources,uniforms,floorAt,width,settings.decorations,
    seededRandom(settings.seed ^ 72289),settings.quality,obstacles,settings.plantsOnly);
  const placement = habitatPlacement({ editable, canvas, scene, camera, target, decorations, items: settings.decorations,
    width, floorAt, resources, renderer, shadeDecorations(node) { obstacles.refresh(node); particles.moveVent(node.position); } });
  const food = createFoodSimulation({ random: seededRandom(settings.seed ^ 31071), floor: floorAt, flow, obstacles });
  for(const root of scene.children.slice(firstScenery)) root.traverse(node=>{
    if(node.material?.isMeshStandardMaterial && (node.material.depthWrite || node.material.alphaTest > 0) && node.material.name!=='Substrate') {
      node.castShadow=true;
    }
  });
  const firstSwimmer=scene.children.length;
  const visitors=[], swimmingContacts=new Map();
  // What the animals use: the anemones, the decorations that make a shelter, the cleaner shrimps,
  // sand that puffs up from the bed, and the surface a fish can ripple.
  const anemones=aquariumHosts(scene).map(node=>node.position);
  const shelters=decorations.filter(node=>TANK_OFFERS.shelter.includes(node.userData.decoration));
  const cleaners=[];
  // The pistol shrimps' burrows, dug as the shrimps first come out; the shrimp gobies keep watch at them.
  const burrows=[];
  const puffs=makeSandPuffs(scene,resources,floorAt,{ current:flow });
  let touchSurface=()=>{};
  // Whether any part of a body lies within the camera's view across, wherever it is in height.
  const seenPoint=new THREE.Vector3();
  const seen=(position,margin)=>{
    seenPoint.copy(position).project(camera);
    return Math.abs(seenPoint.x)-margin/visibleWidth(position.z)<=1;
  };
  const emitters=[];
  const idle = () => {};
  const animateFish = settings.plantsOnly ? idle : makeFish(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 82717),width,habitat,food,
    { visibleWidth, viewCentre:middle.at, waterline:depth.waterline, obstacles, smart, visitors, swimmingContacts, emitters, edgeExits:true,
      anemones, shelters, cleaners, burrows, puff:puffs.puff, surface:(x,z)=>touchSurface(x,z), current:flow, seen });
  const animateTurtles = settings.plantsOnly ? idle : makeTurtles(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 8139),visibleWidth,
    { visitors, swimmingContacts, obstacles, smart, waterline:depth.waterline, current:flow,
      scare:(x,y,z,radius)=>animateFish.startle?.(x,y,z,radius,.5), surface:(x,z)=>touchSurface(x,z) });
  animateTurtles(0,1);
  // The fish school only draws the fish; the animals watch the fish themselves.
  const swimmers=scene.children.slice(firstSwimmer).filter(node=>node!==animateFish.school);
  const animateInhabitants = settings.plantsOnly ? idle : makeInhabitants(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 52773),width,habitat,food,
    { smart, obstacles, visibleWidth, viewCentre:middle.at, waterline:depth.waterline, swimmers, current:flow, visitors, swimmingContacts, emitters,
      cleaners, burrows, puff:puffs.puff, mark:puffs.mark, snap:puffs.snap, shelters, scare:(x,y,z,radius)=>animateFish.startle?.(x,y,z,radius,.7) });
  const residents = scene.children.slice(firstSwimmer);
  // The plants answer the grazers' bites.
  const grazing = makeGrazingBites(uniforms.tankBites, swimmingContacts, visitors);
  // Soft shadows on the sand under swimmers near the bed, fading towards the surface.
  const contact = makeContactShadows(scene, resources, Math.max(1, swimmingContacts.size), { strength: .42, far: 40 });
  function shadeBed() {
    let index = 0;
    for (const [mesh, actor] of swimmingContacts) {
      const half = actor.contact?.half;
      if (!mesh.visible || !half) { contact.hide(index++); continue; }
      const { x, y, z } = mesh.position, ground = floorAt(x, z), lift = Math.max(0, y - ground);
      contact.set(index++, x, ground + .03, z, mesh.rotation.y, half[0] * (1 + lift * .12), half[2] * 1.3 * (1 + lift * .12), Math.exp(-lift * .42));
    }
    contact.commit();
  }
  // The six lowest swimmers brush the plants they pass; faster fish part the leaves further.
  const brushedBy = new Map(), brushers = [];
  function brushPlants(delta) {
    const slots = uniforms.tankContacts.value;
    brushers.length = 0;
    for (const mesh of swimmingContacts.keys()) {
      const last = brushedBy.get(mesh);
      if (!mesh.visible) { brushedBy.delete(mesh); continue; }
      const speed = last && delta > 0 ? last.distanceTo(mesh.position) / delta : 0;
      if (last) last.copy(mesh.position);
      else brushedBy.set(mesh, mesh.position.clone());
      mesh.userData.brushSpeed = speed;
      brushers.push(mesh);
    }
    brushers.sort((a, b) => a.position.y - b.position.y);
    for (let i = 0; i < slots.length; i++) {
      const mesh = brushers[i];
      if (!mesh) { slots[i].w = 0; continue; }
      slots[i].set(mesh.position.x, mesh.position.y, mesh.position.z,
        Math.min(.75, .2 + mesh.userData.brushSpeed * .24) * Math.min(1.6, mesh.scale.x));
    }
  }
  const receivers=emitters.map(source=>source.position);
  // With realistic light the glowing animals and colonies light more of what is around them.
  const colonyLights=movingHabitatLights(scene,sources,(settings.quality==='high'?2:1)+(realistic?1:0),{stationary:true,receivers});
  const fishLights=movingHabitatLights(scene,emitters,(settings.quality==='eco'?1:settings.quality==='high'?3:2)+(realistic?1:0),{receivers});
  faunaBatchLayers(scene,camera);
  const lampPower = realistic ? 1.9 : 1;
  const shadows = habitatShadows(renderer, scene, sun, resources, settings.quality, residents);
  shadows.configure(settings.shadows);
  contact.setVisible(settings.shadows !== 'off');
  const paintFood = settings.plantsOnly ? idle : makeFood(scene,resources,uniforms,food);
  const particles = makeWaterParticles(scene,resources,uniforms,seededRandom(settings.seed ^ 19753),settings,width,vents,floorAt);
  const { ripple, strength } = surfaceRipple(scene,resources);
  touchSurface=(x,z)=>{
    if (tap.strength>.3) return;
    ripple.position.set(x,depth.waterline,z);
    ripple.quaternion.copy(camera.quaternion);
    tap.strength=.55;
    uniforms.tankDisturbance.value.set(x,depth.waterline,z,elapsed);
  };
  scene.traverse((node)=>{
    if (node.isMesh && node.material.isMeshStandardMaterial) node.receiveShadow=true;
  });
  const ray = new THREE.Raycaster();
  const tapPlane = new THREE.Plane(new THREE.Vector3(0,0,1),-1.68);
  const tap = { point:new THREE.Vector3(), strength:0 };
  const cursor = new THREE.Vector2();
  let elapsed = 0;
  let firstDraw = true;
  const targetStep = new THREE.Vector3();
  let previousSample;
  let light = 1;
  const resize = habitatViewport(canvas, renderer, camera, bloom, settings.quality, (w, h) => {
    backdrop.resize(camera.aspect, w, h);
    particles.resize(h);
  });

  const surfaceTextures=sceneSurfaceTextures(scene,uniforms.tankTime);
  const texturesControl = habitatTextureSwitch(pool => loadAquariumTextures(pool, settings.quality), maps => {
    gardenTextures(maps);
    surfaceTextures(maps);
    uniforms.tankRockMap.value = maps.rock ?? null;
    uniforms.tankSandMap.value = maps.sand ?? null;
    const materials = new Set();
    scene.traverse(node => { if (node.material?.isMeshStandardMaterial) materials.add(node.material); });
    for (const material of materials) {
      if (material.name === 'Substrate') material.normalMap = maps.sandNormal ?? null;
      if (material.name === 'Coastal boulders') material.map = maps.boulderMap ?? null;
      material.needsUpdate = true;
    }
  });
  configureSampling(settings, bloom, texturesControl, renderer);
  return {
    ratio,
    setTextures(enabled) {
      uniforms.tankTextured.value = enabled ? 1 : 0;
      return texturesControl.setEnabled(enabled);
    },
    configure(value) {
      appearance = value;
      configureSampling(value, bloom, texturesControl, renderer);
      shadows.configure(value.shadows);
      contact.setVisible(value.shadows !== 'off');
      daylight.set(LIGHT_TONES[value.lightTone]);
    },
    ...placement,
    isFeeding: food.active,
    setLight({ day, twilight, moon = .6 }, lighting = appearance) {
      const night = 1-THREE.MathUtils.smoothstep(day+twilight*.49,.09,.69);
      const nightBrightness = lighting.nightBrightness / 100;
      const brightness = THREE.MathUtils.lerp(appearance.brightness / 100, nightBrightness, night);
      const waterBrightness = THREE.MathUtils.lerp(1, nightBrightness, night);
      light=day;
      const emission=lighting.nightBioluminescence === false ? 0 : night*lighting.glowIntensity/100;
      // Realistic nights are darker and moonlit; vivid ones take on the colour of the reef's own glow.
      const adaptation=Math.min(1,emission)*(realistic ? .45 : 1);
      bloom.setStyle(realistic ? 'realistic' : 'vivid', night);
      uniforms.tankNight.value=emission;
      scene.environmentIntensity=(.030+.24*day)*brightness;
      uniforms.tankLight.value=.12+day*.88;
      sky.color.copy(moonlight).lerp(daylight,day).lerp(evening,twilight*.21).lerp(reefMoon,adaptation*.70);
      sky.groundColor.copy(nightFloor).lerp(dayFloor,day);
      sky.intensity=(.23 + (.34+moon*.14)*(1-day) + day*1.04 + twilight*.20) * brightness*(1.-adaptation*.37)*(realistic ? 1-.22*night : 1);
      const directionX=THREE.MathUtils.lerp(13,-14.3,day), height=16+10*day-7*twilight;
      if (Math.abs(sun.position.x-directionX)>.01 || Math.abs(sun.position.y-height)>.01) {
        sun.position.set(directionX,height,5.6);
        renderer.shadowMap.needsUpdate=true;
      }
      sun.color.copy(moonlight).lerp(daylight,day).lerp(evening,twilight*.70);
      sun.intensity=(.17 + (.22+moon*.19)*(1-day) + day*2.21 + twilight*.58) * brightness*(realistic ? 1-.20*night : 1);
      rim.color.copy(dayRim).lerp(reefRim,adaptation);
      rim.intensity=(.15+day*.20+adaptation*.19)*brightness;
      scene.fog.color.copy(darkFog).lerp(dayFog,day).lerp(reefFog,adaptation*.72).multiplyScalar(waterBrightness);
      scene.fog.density=water.fog*(1.21-day*.04);
      backdrop.light(day,twilight,waterBrightness);
    },
    feed(clientX, clientY) {
      if (settings.plantsOnly) return false;
      const bounds=canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return false;
      cursor.set((clientX-bounds.left)/bounds.width*2-1,1-(clientY-bounds.top)/bounds.height*2);
      ray.setFromCamera(cursor,camera);
      const z = THREE.MathUtils.lerp(-9.2, 7.1, THREE.MathUtils.clamp((clientY-bounds.top)/bounds.height, .08, .92));
      tapPlane.constant=-z;
      if (!ray.ray.intersectPlane(tapPlane,tap.point)) return false;
      const x = THREE.MathUtils.clamp(tap.point.x, -visibleWidth(z)*.96, visibleWidth(z)*.96);
      if (!food.drop(x,z,depth.waterline,appearance.feedType,appearance.portion)) return false;
      animateFish.startle?.(x,depth.waterline-.55,z);
      animateInhabitants.startle?.(x,z);
      animateTurtles.startle?.(x,z);
      uniforms.tankDisturbance.value.set(x,tap.point.y,z,elapsed);
      tap.strength=1;
      ripple.position.copy(tap.point);
      ripple.quaternion.copy(camera.quaternion);
      return true;
    },
    draw(delta, measuring = false, firstFrame = false) {
      if (!resize(appearance.powerSaver)) return;
      const started = measuring ? performance.now() : 0;
      const steps=Math.max(1,Math.ceil(delta/(1/40)));
      const step=delta/steps;
      middle.update();
      for (let i=0; i<steps; i++) {
        elapsed+=step;
        uniforms.tankTime.value=elapsed;
        if (food.active()) food.step(step);
        animateTurtles(elapsed,light);
        animateFish(step,light);
        animateInhabitants(elapsed,step,light);
      }
      animateTurtles.commit?.();
      animateInhabitants.commit?.();
      animateFish.commit?.();
      if (!settings.plantsOnly) {
        grazing.update(elapsed);
        brushPlants(delta);
        particles.bodies(swimmingContacts);
        shadeBed();
        puffs.update(delta,light);
      }
      const simulationMs = measuring ? performance.now()-started : 0;
      let reversals;
      if (measuring) {
        reversals=[];
        let index=0;
        for (const [mesh,fish] of swimmingContacts) {
          if (mesh.visible) {
            const sample=fish.frameSample ??= {position:mesh.position.clone(),direction:new THREE.Vector3(),at:-1};
            const step=targetStep.subVectors(mesh.position,sample.position);
            if (!firstFrame && previousSample!==undefined && sample.at===previousSample && delta>0 && step.lengthSq()>(delta*.36)**2) {
              step.normalize();
              if (sample.direction.dot(step)<-.5) reversals.push(index);
              sample.direction.copy(step);
            } else sample.direction.set(0,0,0);
            sample.position.copy(mesh.position);
            sample.at=started;
          }
          index++;
        }
      }
      previousSample=measuring ? started : undefined;
      tap.strength=Math.max(0,tap.strength-delta*1.26);
      // Draw the fully transparent ripple once so its shader is ready at the first touch.
      ripple.visible=firstDraw || tap.strength>0;
      firstDraw=false;
      strength.value=tap.strength;
      if (!editable) {
        const sway=Math.sin(elapsed*.102);
        camera.position.x=.22+sway*parallax;
        camera.position.y=depth.eye+Math.sin(elapsed*.16)*.10;
        target.x=.50+sway*parallax*.32;
        camera.lookAt(target);
      }
      paintFood();
      fishLights(delta,uniforms.tankNight.value*lampPower);
      colonyLights(delta,uniforms.tankNight.value*lampPower);
      shadows.update(delta);
      const geometry=bloom.draw(scene,camera,uniforms.tankNight.value,appearance.gamma,measuring,appearance.ambientOcclusion);
      if (measuring) return {simulationMs,reversals,geometry};
    },
    dispose() {
      texturesControl.dispose();
      scene.traverse((object) => { if (object.isInstancedMesh) object.dispose(); });
      resources.dispose();
      scene.children.forEach(node=>{if(node.isPointLight) node.shadow.dispose();});
      sun.shadow.dispose();
      // A rebuilt scene reuses this canvas and its WebGL context, including pixel-store state.
      renderer.resetState();
      renderer.dispose();
    },
  };
}
