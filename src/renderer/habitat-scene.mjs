import * as THREE from '../../node_modules/three/build/three.module.js';
import { aquariumResources, seededRandom } from './aquarium-materials.mjs';
import { makeAquariumBloom } from './aquarium-bloom.mjs';
import { habitatPlacement, habitatViewport } from './habitat-viewport.mjs';
import { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } from './habitat-scenery.mjs';
import { makeHabitatFauna } from './habitat-fauna.mjs';
import { loadHabitatTextures } from './habitat-textures.mjs';
import { loadBoulderGeometry } from './aquarium-textures.mjs';
import { habitatTextureSwitch } from './habitat-texture-switch.mjs';
import { movingHabitatLights } from './habitat-local-light.mjs';
import { habitatShadows } from './habitat-shadows.mjs';
import { habitatSkylight } from './habitat-skylight.mjs';

const DAYLIGHT = { neutral: '#fff2db', warm: '#ffc88a', blue: '#c4e7ff' };
// Sky fill and light bounced off the substrate differ between open ground and the forest floor.
const LIGHT = {
  terrarium: { sky: '#dbedff', bounce: '#b67d50', rim: '#fff0d6', fill: 1.15, sun: 2.45 },
  vivarium: { sky: '#e5eee3', bounce: '#666744', rim: '#d3efba', fill: 1.38, sun: 1.62 },
  paludarium: { sky: '#d2e8ec', bounce: '#76867a', rim: '#b2e2e4', fill: 1.22, sun: 2.13 },
  alien: { sky: '#c7cdef', bounce: '#a27076', rim: '#e2c3ff', fill: 1.06, sun: 2.14 },
  rainforest: { sky: '#dce9df', bounce: '#606147', rim: '#d1e792', fill: 1.16, sun: 2.05 },
};

export async function createLandHabitat(canvas, settings, isCurrent = () => true,
  { editable = false, movingLightCount = settings.quality==='eco'?1:settings.quality==='high'?3:2,
    ridges = true, referenceMaterials = false } = {}) {
  if (!isCurrent()) return null;
  const resources = aquariumResources();
  const scene = new THREE.Scene();
  let renderer, sun, texturesControl;
  function dispose() {
    texturesControl?.dispose();
    scene.traverse((node) => { if (node.isInstancedMesh) node.dispose(); });
    resources.dispose();
    scene.children.forEach(node=>{if(node.isPointLight) node.shadow.dispose();});
    sun?.shadow.dispose();
    renderer?.resetState();
    renderer?.dispose();
  }
  try {
    const textures = { useFoliage: settings.environment !== 'alien',
      boulderGeometry: settings.quality === 'eco' ? null : await loadBoulderGeometry(resources) };
    if (!isCurrent()) {
      resources.dispose();
      return null;
    }
    renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'low-power', alpha: false });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    const ratio = canvas.clientWidth / Math.max(1, canvas.clientHeight);
    const camera = new THREE.PerspectiveCamera(36, ratio, .12, 150);
    const eyeZ = 17.5, eyeY = 4.8;
    const target = new THREE.Vector3(0, 2.65, -5.2);
    camera.position.set(0, eyeY, eyeZ);
    camera.lookAt(target);
    const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ratio;
    const visibleWidth = (z) => Math.max(.7, (eyeZ - z) * slope);
    const width = visibleWidth(0);
    const scenery = makeHabitatScenery(scene, resources, { ...settings, textures, editable, ridges, referenceMaterials, plantDensity: settings.plants,
      rockDensity: settings.rocks }, visibleWidth);
    texturesControl = habitatTextureSwitch(pool => loadHabitatTextures(pool, settings.environment, settings.quality), maps => {
      scenery.setTextures(maps);
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    });
    let appearance = settings;
    const smart = () => appearance.smartAnimals;
    const fauna = makeHabitatFauna({ scene, resources, habitat: settings.environment, stock: settings.stock,
      species: window.LastraHabitatFauna.SPECIES[settings.environment], width, floorAt: scenery.floorAt,
      visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
      smart, onContact:scenery.contact,
      random: seededRandom(settings.seed ^ 82717), quality: settings.quality,
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    const lightEmitters=movingHabitatLights(scene,fauna.emitters,movingLightCount,{receivers:fauna.receivers});
    const colonyLights=movingHabitatLights(scene,scenery.glowSources,settings.quality==='high'?2:1,{stationary:true,receivers:fauna.receivers});
    const bloom = makeAquariumBloom(renderer, resources, settings.quality);
    const resize = habitatViewport(canvas, renderer, camera, bloom, settings.quality);
    const placement = habitatPlacement({ editable, canvas, scene, camera, target, decorations: scenery.nodes,
      items: settings.decorations, width, floorAt: scenery.floorAt, resources, renderer, shadeDecorations: scenery.shadeDecorations });
    const palette = LIGHT[settings.environment];
    if(!referenceMaterials) habitatSkylight(scene,renderer,resources,palette.sky,palette.bounce,
      ['vivarium','rainforest'].includes(settings.environment)?.62:.12);
    const skyDay = new THREE.Color(palette.sky), sky = new THREE.HemisphereLight(skyDay, palette.bounce);
    sun = new THREE.DirectionalLight();
    sun.target.position.set(0, 0, -6);
    sun.position.set(-20, 26, -13);
    sun.shadow.bias = -.00035;
    sun.shadow.normalBias = .025;
    const span = Math.max(12, Math.min(42, width * 1.35));
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: 21, bottom: -17, near: .5, far: 85 });
    sun.shadow.camera.updateProjectionMatrix();
    const shadows = habitatShadows(renderer, scene, sun, resources, settings.quality, fauna.meshes);
    shadows.configure(settings.shadows);
    const rim = new THREE.DirectionalLight();
    rim.position.set(5, 6, -12);
    scene.add(sky, sun, sun.target, rim);
    const dayRim = new THREE.Color(palette.rim);
    const moonlight = new THREE.Color('#a9c8ff'), dusk = new THREE.Color('#ff9f6b');
    const dayTone = new THREE.Color(DAYLIGHT[settings.lightTone]);
    const ray = new THREE.Raycaster(), cursor = new THREE.Vector2(), point = new THREE.Vector3();
    const tapPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let glow = 0, day = 1, elapsed = 0;

    return {
      ratio, ...placement, dispose, setTextures: texturesControl.setEnabled,
      configure(value) { appearance = value; shadows.configure(value.shadows); dayTone.set(DAYLIGHT[value.lightTone]); },
      setLight(phase, lighting = appearance) {
        day = phase.day;
        const night = 1 - THREE.MathUtils.smoothstep(day + phase.twilight * .49, .09, .69);
        const brightness = THREE.MathUtils.lerp(appearance.brightness, lighting.nightBrightness, night) / 100;
        glow = lighting.nightBioluminescence ? night * lighting.glowIntensity / 100 : 0;
        sky.color.copy(moonlight).lerp(skyDay, day);
        sky.intensity = THREE.MathUtils.lerp(.24 + phase.moon * .09, palette.fill * .73, day) * brightness;
        scene.environmentIntensity=(.045+.32*day)*brightness;
        sun.color.copy(moonlight).lerp(dayTone, day).lerp(dusk, phase.twilight * .76);
        const sunHeight=38*(.40+.26*day-.20*phase.twilight);
        if(Math.abs(sun.position.y-sunHeight)>.02) {
          const reach=Math.sqrt(38**2-sunHeight**2);
          sun.position.set(reach*Math.sin(.63-1.42*day),sunHeight,sun.target.position.z-reach*Math.cos(.63-1.42*day));
          renderer.shadowMap.needsUpdate=true;
        }
        sun.intensity = (.44 + palette.sun * day + .52 * phase.twilight) * brightness;
        rim.color.copy(moonlight).lerp(dayRim, day);
        rim.intensity = (.095 + day * .22) * brightness;
        scenery.light(day, phase.twilight, brightness, glow);
      },
      feed(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        cursor.set(2 * (clientX - rect.left) / rect.width - 1, 1 - 2 * (clientY - rect.top) / rect.height);
        ray.setFromCamera(cursor, camera);
        // Taps above the horizon call animals to the far bank on the same sight line.
        const ground = ray.ray.intersectPlane(tapPlane, point);
        const z = THREE.MathUtils.clamp(ground ? ground.z : -11, -11, 5);
        if (Math.abs(ray.ray.direction.z) > .001) ray.ray.at((z - ray.ray.origin.z) / ray.ray.direction.z, point);
        return fauna.attract(THREE.MathUtils.clamp(point.x, -width * .94, width * .94), z);
      },
      isFeeding: fauna.isAttracted,
      draw(delta, measuring = false) {
        if (!resize()) return;
        const started = measuring ? performance.now() : 0;
        elapsed += delta;
        scenery.update(elapsed);
        fauna.update(elapsed, delta, day, glow);
        lightEmitters(delta,glow);
        colonyLights(delta,glow);
        if (!editable) {
          camera.position.x = Math.sin(elapsed * .085) * Math.min(.60, width * .045);
          camera.lookAt(target);
        }
        const simulationMs = measuring ? performance.now() - started : 0;
        shadows.update(delta);
        const geometry=bloom.draw(scene,camera,glow,appearance.gamma,measuring,appearance.ambientOcclusion);
        if (measuring) return { simulationMs, reversals: [], geometry };
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
