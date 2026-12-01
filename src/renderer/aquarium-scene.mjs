import * as THREE from '../../node_modules/three/build/three.module.js';
import { aquariumResources, seededRandom } from './aquarium-materials.mjs';
import { makeAquariumBloom } from './aquarium-bloom.mjs';
import { makeTankGlass, makeWaterBackdrop, makeWaterParticles, makeWaterSurface, WATERS } from './aquarium-water.mjs';
import { floorAt, makeHabitat } from './aquarium-habitat.mjs';
import { makeFish } from './aquarium-fish.mjs';
import { makeInhabitants } from './aquarium-inhabitants.mjs';
import { createFoodSimulation, makeFood } from './aquarium-feeding.mjs';
import { makeDecorations, positionDecoration } from './aquarium-decorations.mjs';
import { loadAquariumTextures } from './aquarium-textures.mjs';
import { makeTurtles } from './aquarium-turtles.mjs';
import { aquariumObstacles } from './aquarium-obstacles.mjs';
import { makeAquariumPreviewCamera } from './aquarium-preview-camera.mjs';

const PIXEL_BUDGET = { eco: 670_000, balanced: 1_430_000, high: 2_350_000 };
const CURRENTS = { calm: .21, gentle: .74, strong: 1.48 };
const LIGHT_TONES = { neutral: '#d9fcff', warm: '#ffdcac', blue: '#91c7ff' };
const DEPTHS = { shallow: { lens: 33, eye: 4.1, aim: 3.05, waterline: 6.8 },
  standard: { lens: 35, eye: 3.82, aim: 3.18, waterline: 7.25 },
  deep: { lens: 39, eye: 4.03, aim: 3.31, waterline: 8.15 } };
const EYE_Z = 17.5;

function configureShadows(renderer, light, width, quality) {
  if (quality === 'eco') return;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  light.castShadow = true;
  light.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
  light.shadow.radius = 2.6;
  light.shadow.normalBias = .055;
  light.shadow.bias = -.0005;
  const camera = light.shadow.camera;
  Object.assign(camera, { left: -width*1.44, right: width*1.44, top: 34, bottom: -25, near: .25, far: 105 });
  camera.updateProjectionMatrix();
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
  const textures = await loadAquariumTextures(resources,settings.quality);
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
  const uniforms = { tankTime: { value: 0 }, tankLight: { value: .76 }, tankNight: { value: 0 }, tankFlow: { value: flow },
    tankDisturbance: { value: new THREE.Vector4(0,0,0,-10) },
    tankRockMap: { value: textures.rock }, tankSandMap: { value: textures.sand }, surfaceHeight: { value: depth.waterline } };
  const daylight = new THREE.Color(LIGHT_TONES[settings.lightTone]), moonlight = new THREE.Color('#b1d2f7'), evening = new THREE.Color('#ffd29b');
  const dayFloor = new THREE.Color('#92c2c6'), nightFloor = new THREE.Color('#7299b6');
  const water = WATERS[settings.water];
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
  const width = visibleWidth(0);
  const parallax = Math.min(.74,width*.052);
  configureShadows(renderer,sun,width,settings.quality);
  const obstacles = aquariumObstacles();
  const habitat = makeHabitat(scene,resources,uniforms,settings,seededRandom(settings.seed),visibleWidth,textures,obstacles);
  const { vents, nodes: decorations } = makeDecorations(scene,resources,uniforms,floorAt,width,settings.decorations,
    seededRandom(settings.seed ^ 72289),settings.quality,obstacles);
  const previewCamera = editable ? makeAquariumPreviewCamera(canvas, camera, target, decorations, width, floorAt) : null;
  const food = createFoodSimulation({ random: seededRandom(settings.seed ^ 31071), floor: floorAt, flow });
  const firstSwimmer=scene.children.length;
  const visitors=[], swimmingContacts=new Map();
  const animateFish = makeFish(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 82717),width,habitat,food,
    { visibleWidth, waterline:depth.waterline, obstacles, visitors, swimmingContacts });
  const animateTurtles = makeTurtles(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 8139),visibleWidth,
    { visitors, swimmingContacts });
  animateTurtles(0,1);
  const swimmers=scene.children.slice(firstSwimmer);
  const animateInhabitants = makeInhabitants(scene,resources,uniforms,settings,seededRandom(settings.seed ^ 52773),width,habitat,food,
    { obstacles, visibleWidth, waterline:depth.waterline, swimmers, current:flow, visitors, swimmingContacts });
  const paintFood = makeFood(scene,resources,uniforms,food);
  const sizeParticles = makeWaterParticles(scene,resources,uniforms,seededRandom(settings.seed ^ 19753),settings,width,vents,floorAt);
  const { ripple, strength } = surfaceRipple(scene,resources);
  if (renderer.shadowMap.enabled) scene.traverse((node)=>{
    if (node.isMesh && node.material.isMeshStandardMaterial) node.receiveShadow=true;
  });
  const ray = new THREE.Raycaster();
  const tapPlane = new THREE.Plane(new THREE.Vector3(0,0,1),-1.68);
  const tap = { point:new THREE.Vector3(), strength:0 };
  const cursor = new THREE.Vector2();
  let lastWidth;
  let lastHeight;
  let lastPixelWidth;
  let elapsed = 0;
  let firstDraw = true;
  const targetStep = new THREE.Vector3();
  let previousSample;
  let light = 1;
  let appearance = settings;
  let placementHalo;
  let highlightedDecoration = null;
  const decorationBounds = new THREE.Box3();
  const decorationSize = new THREE.Vector3();

  function resize() {
    const w=canvas.clientWidth, h=canvas.clientHeight;
    if (!w || !h) return false;
    const pixelWidth=Math.max(1,Math.round(canvas.getBoundingClientRect().width*window.devicePixelRatio));
    if (w!==lastWidth || h!==lastHeight || pixelWidth!==lastPixelWidth) {
      lastWidth=w;
      lastHeight=h;
      lastPixelWidth=pixelWidth;
      const resolution=Math.min(pixelWidth/w,1.6,Math.sqrt(PIXEL_BUDGET[settings.quality]/(w*h)));
      const renderWidth=Math.max(1,Math.round(w*resolution)), renderHeight=Math.max(1,Math.round(h*resolution));
      renderer.setSize(renderWidth,renderHeight,false);
      bloom.resize(renderWidth,renderHeight);
      camera.aspect=w/h;
      camera.updateProjectionMatrix();
      backdrop.resize(camera.aspect,renderWidth,renderHeight);
      sizeParticles(h*resolution);
    }
    return true;
  }

  function highlightDecoration(index) {
    highlightedDecoration = index;
    const object = decorations[index];
    if (!object) {
      if (placementHalo) placementHalo.visible = false;
      return;
    }
    if (!placementHalo) {
      const geometry = resources.keep(new THREE.RingGeometry(.93, 1, 60).rotateX(-Math.PI / 2));
      const material = resources.keep(new THREE.MeshBasicMaterial({
        color: '#a6ffeb', transparent: true, opacity: .83, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
      }));
      placementHalo = new THREE.Mesh(geometry, material);
      placementHalo.renderOrder = 28;
      scene.add(placementHalo);
    }
    const { x, z } = object.position;
    const size = decorationBounds.setFromObject(object).getSize(decorationSize);
    placementHalo.visible = true;
    placementHalo.position.set(x, object.position.y + .17, z);
    placementHalo.scale.set(Math.max(.82, size.x * .64), 1, Math.max(.66, size.z * .64));
  }

  return {
    ratio,
    configure(value) { appearance = value; daylight.set(LIGHT_TONES[value.lightTone]); },
    setCamera: previewCamera?.setView,
    pickDecoration: previewCamera?.pick,
    decorationPlacement: previewCamera?.placement,
    highlightDecoration,
    previewDecoration(index, item) {
      const object = decorations[index];
      if (!object || settings.decorations[index].type !== item.type) return;
      // Placement edits move the same model until the committed scene recomputes its obstacles and vents.
      positionDecoration(object,item,floorAt,width);
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      if (index === highlightedDecoration) highlightDecoration(index);
    },
    isFeeding: food.active,
    setLight({ day, twilight, moon = .6 }, lighting = appearance) {
      const night = 1-THREE.MathUtils.smoothstep(day+twilight*.49,.09,.69);
      const nightBrightness = lighting.nightBrightness / 100;
      const brightness = THREE.MathUtils.lerp(appearance.brightness / 100, nightBrightness, night);
      const waterBrightness = THREE.MathUtils.lerp(1, nightBrightness, night);
      light=day;
      const emission=lighting.nightBioluminescence === false ? 0 : night*lighting.glowIntensity/100;
      const adaptation=Math.min(1,emission);
      uniforms.tankNight.value=emission;
      uniforms.tankLight.value=.12+day*.88;
      sky.color.copy(moonlight).lerp(daylight,day).lerp(evening,twilight*.21).lerp(reefMoon,adaptation*.70);
      sky.groundColor.copy(nightFloor).lerp(dayFloor,day);
      sky.intensity=(.37 + (.54+moon*.19)*(1-day) + day*1.28 + twilight*.31) * brightness*(1.-adaptation*.37);
      sun.color.copy(moonlight).lerp(daylight,day).lerp(evening,twilight*.70);
      sun.intensity=(.17 + (.22+moon*.19)*(1-day) + day*2.21 + twilight*.58) * brightness;
      rim.color.copy(dayRim).lerp(reefRim,adaptation);
      rim.intensity=(.31+day*.31+adaptation*.43)*brightness;
      scene.fog.color.copy(darkFog).lerp(dayFog,day).lerp(reefFog,adaptation*.72).multiplyScalar(waterBrightness);
      scene.fog.density=water.fog*(1.21-day*.04);
      backdrop.light(day,twilight,waterBrightness);
    },
    feed(clientX, clientY) {
      const bounds=canvas.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return false;
      cursor.set((clientX-bounds.left)/bounds.width*2-1,1-(clientY-bounds.top)/bounds.height*2);
      ray.setFromCamera(cursor,camera);
      const z = THREE.MathUtils.lerp(-9.2, 7.1, THREE.MathUtils.clamp((clientY-bounds.top)/bounds.height, .08, .92));
      tapPlane.constant=-z;
      if (!ray.ray.intersectPlane(tapPlane,tap.point)) return false;
      const x = THREE.MathUtils.clamp(tap.point.x, -visibleWidth(z)*.96, visibleWidth(z)*.96);
      if (!food.drop(x,z,depth.waterline,appearance.feedType,appearance.portion)) return false;
      uniforms.tankDisturbance.value.set(tap.point.x,tap.point.y,tap.point.z,elapsed);
      tap.strength=1;
      ripple.position.copy(tap.point);
      ripple.quaternion.copy(camera.quaternion);
      return true;
    },
    draw(delta, measuring = false, firstFrame = false) {
      if (!resize()) return;
      const started = measuring ? performance.now() : 0;
      const steps=Math.max(1,Math.ceil(delta/(1/40)));
      const step=delta/steps;
      for (let i=0; i<steps; i++) {
        elapsed+=step;
        uniforms.tankTime.value=elapsed;
        if (food.active()) food.step(step);
        animateTurtles(elapsed,light);
        animateFish(step,light);
        animateInhabitants(elapsed,step,light);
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
      if (uniforms.tankNight.value > 0) bloom.draw(scene,camera,uniforms.tankNight.value);
      else renderer.render(scene,camera);
      if (measuring) return {simulationMs,reversals};
    },
    dispose() {
      scene.traverse((object) => { if (object.isInstancedMesh) object.dispose(); });
      resources.dispose();
      sun.shadow.dispose();
      // A rebuilt scene reuses this canvas and its WebGL context, including pixel-store state.
      renderer.resetState();
      renderer.dispose();
    },
  };
}
