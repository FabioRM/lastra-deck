import * as THREE from '../../node_modules/three/build/three.module.js';
import { aquariumResources, seededRandom } from './aquarium-materials.mjs';
import { makeAquariumBloom } from './aquarium-bloom.mjs';
import { makeFood } from './aquarium-feeding.mjs';
import { habitatPlacement, habitatViewport } from './habitat-viewport.mjs';
import { makeHabitatScenery, habitatChannelZ, HABITAT_WATER_LEVEL } from './habitat-scenery.mjs';
import { makeHabitatFauna } from './habitat-fauna.mjs';
import { sceneSurfaceTextures } from './habitat-surface-tiles.mjs';
import { loadHabitatTextures } from './habitat-textures.mjs';
import { loadBoulderGeometry } from './aquarium-textures.mjs';
import { habitatTextureSwitch } from './habitat-texture-switch.mjs';
import { habitatLightResponse, movingHabitatLights } from './habitat-local-light.mjs';
import { habitatShadows } from './habitat-shadows.mjs';
import { habitatSkylight } from './habitat-skylight.mjs';
import { makeHabitatRain, showerLevel } from './habitat-rain.mjs';
import { habitatDiagnostics } from './habitat-diagnostics.mjs';

const DAYLIGHT = { neutral: '#fff2db', warm: '#ffc88a', blue: '#c4e7ff' };
// Sky fill and light bounced off the substrate differ between open ground and the forest floor.
const LIGHT = {
  terrarium: { sky: '#dbedff', bounce: '#637e47', rim: '#fff0d6', fill: 1.15, sun: 2.45 },
  vivarium: { sky: '#e5eee3', bounce: '#666744', rim: '#d3efba', fill: 1.38, sun: 1.62 },
  paludarium: { sky: '#fffcdc', bounce: '#acba90', rim: '#fff8d8', fill: 2.03, sun: 2.84 },
  alien: { sky: '#c7cdef', bounce: '#a27076', rim: '#e2c3ff', fill: 1.06, sun: 2.14 },
  rainforest: { sky: '#dce9df', bounce: '#606147', rim: '#d1e792', fill: 1.16, sun: 2.05 },
};

export async function createLandHabitat(canvas, settings, isCurrent = () => true,
  { editable = false, movingLightCount = settings.quality==='eco'?1:settings.quality==='high'?3:2,
    ridges = true, referenceMaterials = false, stillCamera = false } = {}) {
  if (!isCurrent()) return null;
  const resources = aquariumResources();
  const scene = new THREE.Scene();
  let renderer, sun, texturesControl;
  let diagnostics;
  function dispose() {
    diagnostics?.dispose();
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
    const section = settings.environment === 'paludarium';
    const eyeZ = 17.5, eyeY = section ? .91 : 4.8;
    const target = new THREE.Vector3(0, section ? .44 : 2.65, -5.2);
    camera.position.set(0, eyeY, eyeZ);
    camera.lookAt(target);
    const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ratio;
    const visibleWidth = (z) => Math.max(.7, (eyeZ - z) * slope);
    const width = visibleWidth(0);
    const scenery = makeHabitatScenery(scene, resources, { ...settings, textures, editable, ridges, referenceMaterials, plantDensity: settings.plantsOnly ? Math.min(95, settings.botanicalPlants) : settings.plants,
      rockDensity: settings.plantsOnly ? Math.min(100, settings.botanicalRocks) : settings.rocks }, visibleWidth);
    let appearance = settings;
    const smart = () => appearance.smartAnimals;
    const fauna = settings.plantsOnly ? { update() {}, setWeather() {}, isAttracted: () => false, meshes: [], receivers: [], emitters: [] } : makeHabitatFauna({ scene, resources, habitat: settings.environment, stock: settings.stock,
      species: window.LastraHabitatFauna.SPECIES[settings.environment], width, floorAt: scenery.floorAt,
      visibleWidth, decorations: scenery.nodes, staticObstacles: scenery.staticObstacles,
      smart, ecology:scenery.ecology, onContact:scenery.contact, foodRandom:section ? seededRandom(settings.seed ^ 19187) : null,
      random: seededRandom(settings.seed ^ 82717), quality: settings.quality,
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL });
    const drawFood=fauna.food && makeFood(scene,resources,null,fauna.food);
    // Realistic light: glowing animals and plants light more of what is around them, and nothing else glows.
    const realistic = settings.lightStyle === 'realistic', lampPower = realistic ? 1.9 : 1;
    const lightEmitters=movingHabitatLights(scene,fauna.emitters,movingLightCount+(realistic?1:0),{receivers:fauna.receivers});
    const respondToLight=habitatLightResponse(fauna.actors);
    const colonyLights=movingHabitatLights(scene,scenery.glowSources,(settings.quality==='high'?2:1)+(realistic?1:0),{stationary:true,receivers:fauna.receivers});
    const setNeon = (style) => {
      scenery.setLightStyle?.(style);
      for (const mesh of fauna.meshes ?? []) if (mesh.material?.userData.habitatNeon) mesh.material.userData.habitatNeon.value = style === 'realistic' ? 0 : 1;
    };
    setNeon(settings.lightStyle);
    const bloom = makeAquariumBloom(renderer, resources, settings.quality);
    const resize = habitatViewport(canvas, renderer, camera, bloom, settings.quality);
    const placement = habitatPlacement({ editable, canvas, scene, camera, target, decorations: scenery.nodes,
      items: settings.decorations, width, floorAt: scenery.floorAt, resources, renderer, shadeDecorations: scenery.shadeDecorations });
    const palette = LIGHT[settings.environment];
    if(!referenceMaterials) habitatSkylight(scene,renderer,resources,palette.sky,palette.bounce,
      ['vivarium','rainforest','paludarium'].includes(settings.environment)?.62:.12);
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
    fauna.contactShadows?.setVisible(settings.shadows !== 'off');
    const rim = new THREE.DirectionalLight();
    rim.position.set(5, 6, -12);
    scene.add(sky, sun, sun.target, rim);
    const dayRim = new THREE.Color(palette.rim);
    const moonlight = new THREE.Color('#a9c8ff'), dusk = new THREE.Color('#ff9f6b');
    // With vivid glow the night takes on the colour of the world's own light, as the reef does.
    const neonRim = new THREE.Color(scenery.neonColours?.[0] ?? '#2cff8c');
    const glowSky = moonlight.clone().lerp(neonRim, .35), glowFog = neonRim.clone().multiplyScalar(.14).lerp(new THREE.Color('#0a1226'), .45);
    const dayTone = new THREE.Color(DAYLIGHT[settings.lightTone]);
    const ray = new THREE.Raycaster(), cursor = new THREE.Vector2(), point = new THREE.Vector3();
    const tapPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), section ? -HABITAT_WATER_LEVEL : 0);
    const surfaceTextures=sceneSurfaceTextures(scene,scenery.clock);
    texturesControl = habitatTextureSwitch(pool => loadHabitatTextures(pool, settings.environment, settings.quality), maps => {
      scenery.setTextures(maps);
      surfaceTextures(maps);
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
    });
    let glow = 0, day = 1, elapsed = 0, rainLevel = 0, lightLevel=0;
    const rain = makeHabitatRain(scene, resources, { habitat: settings.environment, quality: settings.quality, visibleWidth,
      channelZ: habitatChannelZ, waterLevel: HABITAT_WATER_LEVEL, random: seededRandom(settings.seed ^ 40961) });
    const calmFog = scene.fog?.density;

    return {
      ratio, ...placement, dispose,
      // Where the first visible animal of a species is on the screen, from 0 to 1 across and down, for
      // studying it frame by frame (scripts/capture-habitat.js). null if none is in view.
      // Where the first animal of a species is, or the nth.
      locate(id, nth = 0) {
        const actor = fauna.actors?.filter((a) => a.visible && a.info.id === id && a.renderPosition)[nth];
        if (!actor) return null;
        // The middle of the body rather than the ground under it, so a tall strider stays in the frame.
        const point = actor.renderPosition.clone();
        point.y += ((actor.minY ?? 0) + (actor.maxY ?? 0)) / 2;
        point.project(camera);
        return { u: (point.x + 1) / 2, v: (1 - point.y) / 2, x: actor.x, z: actor.z,
          state: fauna.stateOf?.(actor) ?? null, gesture: actor.gesture?.name ?? null, stem: actor.stemClimb?.stage ?? null,
          log: actor.logClimb?.stage ?? null };
      },
      // A touch on the ground at a point of the habitat, as a tap there would give.
      touchGround(x, z) { return fauna.attract(x, z); },
      // The development layer of tracks and states (Ctrl+Shift+D in the `npm run dev` window).
      setDiagnostics(on) {
        if (!fauna.stateOf) return false;
        diagnostics ??= habitatDiagnostics(scene, fauna, scenery.floorAt);
        diagnostics.set(on);
        return diagnostics.enabled;
      },
      setTextures(enabled) {
        fauna.setTextures?.(enabled);
        return texturesControl.setEnabled(enabled);
      },
      configure(value) {
        appearance = value;
        shadows.configure(value.shadows);
        fauna.contactShadows?.setVisible(value.shadows !== 'off');
        dayTone.set(DAYLIGHT[value.lightTone]);
        setNeon(value.lightStyle);
      },
      setLight(phase, lighting = appearance) {
        day = phase.day;
        const night = 1 - THREE.MathUtils.smoothstep(day + phase.twilight * .49, .09, .69);
        const brightness = THREE.MathUtils.lerp(appearance.brightness, lighting.nightBrightness, night) / 100;
        lightLevel=(.3+.7*day)*brightness;
        glow = lighting.nightBioluminescence ? night * lighting.glowIntensity / 100 : 0;
        // Vivid glow darkens and tints the night so the glow stands out; realistic nights are darker and moonlit.
        const adaptation = Math.min(1, glow) * (realistic ? .45 : 1);
        bloom.setStyle(realistic ? 'realistic' : 'vivid', night);
        sky.color.copy(moonlight).lerp(skyDay, day).lerp(glowSky, adaptation * .7 * (1 - day));
        sky.intensity = THREE.MathUtils.lerp(.24 + phase.moon * .09, palette.fill * .73, day) * brightness
          * (1 - adaptation * .37) * (realistic ? 1 - .22 * night : 1);
        scene.environmentIntensity=(.045+(section ? .54 : .32)*day)*brightness;
        sun.color.copy(moonlight).lerp(dayTone, day).lerp(dusk, phase.twilight * .76);
        const sunHeight=38*(.40+.26*day-.20*phase.twilight);
        if(Math.abs(sun.position.y-sunHeight)>.02) {
          const reach=Math.sqrt(38**2-sunHeight**2);
          sun.position.set(reach*Math.sin(.63-1.42*day),sunHeight,sun.target.position.z+(section || settings.environment==='terrarium' ? 1 : -1)*reach*Math.cos(.63-1.42*day));
          renderer.shadowMap.needsUpdate=true;
        }
        sun.intensity = (.44 + palette.sun * day + .52 * phase.twilight) * brightness * (realistic ? 1 - .20 * night : 1);
        rim.color.copy(moonlight).lerp(dayRim, day).lerp(neonRim, adaptation * .5);
        rim.intensity = (.095 + day * .22 + adaptation * .17) * brightness;
        // Clear-sky levels, dimmed under a shower while drawing.
        sun.userData.clear = sun.intensity; sky.userData.clear = sky.intensity; rim.userData.clear = rim.intensity;
        scenery.light(day, phase.twilight, brightness, glow);
        if (scene.fog && adaptation > 0) scene.fog.color.lerp(glowFog, adaptation * .72);
      },
      feed(clientX, clientY) {
        if (settings.plantsOnly) return false;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        cursor.set(2 * (clientX - rect.left) / rect.width - 1, 1 - 2 * (clientY - rect.top) / rect.height);
        ray.setFromCamera(cursor, camera);
        // Taps above the horizon call animals to the far bank on the same sight line.
        const ground = ray.ray.intersectPlane(tapPlane, point);
        let z = THREE.MathUtils.clamp(ground ? ground.z : -11, -11, 5);
        if(fauna.food) {
          // A touch on the canopy or the front glass still drops into the open pool
          // along the same screen column, within swimming reach of the residents.
          for(let i=0;i<2;i++) {
            if(Math.abs(ray.ray.direction.z)>.001) ray.ray.at((z-ray.ray.origin.z)/ray.ray.direction.z,point);
            const channel=habitatChannelZ(point.x);
            z=THREE.MathUtils.clamp(z,channel-1.1,channel+1.1);
          }
          if(Math.abs(ray.ray.direction.z)>.001) ray.ray.at((z-ray.ray.origin.z)/ray.ray.direction.z,point);
          const x=THREE.MathUtils.clamp(point.x,-visibleWidth(z)*.94,visibleWidth(z)*.94);
          if(!fauna.food.drop(x,z,HABITAT_WATER_LEVEL,appearance.feedType,appearance.portion)) return false;
          scenery.contact(x,HABITAT_WATER_LEVEL,z);
          fauna.attract(x,z);
          return true;
        }
        if (Math.abs(ray.ray.direction.z) > .001) ray.ray.at((z - ray.ray.origin.z) / ray.ray.direction.z, point);
        return fauna.attract(THREE.MathUtils.clamp(point.x, -width * .94, width * .94), z);
      },
      isFeeding: fauna.isAttracted,
      draw(delta, measuring = false) {
        if (!resize(appearance.powerSaver)) return;
        const started = measuring ? performance.now() : 0;
        elapsed += delta;
        scenery.update(elapsed);
        if (rain) {
          // Showers come and go on the habitat's own clock; the sky dims, the mist thickens and shadows soften.
          const target = showerLevel(elapsed, appearance.rain);
          rainLevel += (target - rainLevel) * Math.min(1, Math.max(0, delta) * 1.5);
          rain.update(elapsed, delta, rainLevel, day);
          rain.resize(canvas.height * 2.4);
          // Rain and mist wet the surfaces; the alien dust only veils the light, and its meteors flash at night.
          const { veil, wet, flash } = rain.effect(rainLevel, day);
          scenery.setRain(veil, wet);
          fauna.setWeather(veil);
          fauna.meteor?.(flash);
          if (scene.fog && calmFog) scene.fog.density = calmFog * (1 + (rain.dust ? 1.4 : rain.mist ? .35 : .6) * veil);
          if (sun.userData.clear !== undefined) {
            sun.intensity = sun.userData.clear * (1 - .5 * veil);
            sky.intensity = sky.userData.clear * (1 - .14 * veil) + .9 * flash;
            rim.intensity = rim.userData.clear * (1 - .3 * veil);
          }
          sun.shadow.intensity = 1 - .5 * veil;
        }
        fauna.setPixelScale?.(canvas.height * 2.4);
        fauna.update(elapsed, delta, day, glow);
        diagnostics?.update(elapsed);
        // Where the paludarium's animals break the water: swimmers whose backs reach the surface, waders' steps.
        if (rain?.ring && settings.environment === 'paludarium') {
          for (const a of fauna.actors) {
            if (!a.visible || !a.renderPosition || (a.velocity ?? 0) < .04 || elapsed < (a.rippleAt ?? 0)) continue;
            const { x, y, z } = a.renderPosition;
            const wading = a.info.movement === 'wade' && y < HABITAT_WATER_LEVEL - .02;
            const surfacing = a.swims && Math.abs(y + a.maxY - HABITAT_WATER_LEVEL) < .1 || a.surfaceSwimmer && (a.immersion ?? 0) > .4;
            if (!wading && !surfacing) continue;
            rain.ring(x, z, (wading ? .18 : .26) * a.scale);
            a.rippleAt = elapsed + (wading ? .55 : 1.2) + (a.phase ?? 0) * .1;
          }
        }
        drawFood?.();
        const lamps=lightEmitters(delta,glow*lampPower);
        respondToLight(elapsed,lightLevel,1-day,lamps);
        colonyLights(delta,glow*lampPower);
        // A still camera for studying one subject frame by frame (scripts/capture-habitat.js).
        if (!editable && !stillCamera) {
          camera.position.x = Math.sin(elapsed * .085) * Math.min(.60, width * .045);
          camera.lookAt(target);
        }
        const simulationMs = measuring ? performance.now() - started : 0;
        shadows.update(delta);
        scenery.reflectPool?.(renderer,scene,camera,delta === 0);
        const geometry=bloom.draw(scene,camera,glow,appearance.gamma,measuring,appearance.ambientOcclusion);
        if (measuring) return { simulationMs, reversals: [], geometry };
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
