'use strict';

{
  const { normalizeAquarium, activeHabitat, ENVIRONMENTS, aquariumLight } = window.LastraAquariumSettings;
  const { habitatFrameRate, habitatRenderSettings } = window.LastraAquariumSettings;
  const geometryFields = ['plantsOnly', 'botanicalPlants', 'botanicalRocks', 'botanicalObjects', 'environment', 'plant', 'seed', 'layout', 'substrate', 'growth', 'water', 'bubbles', 'quality', 'tank', 'depth',
    'current', 'plants', 'rocks', 'rockStyle', 'algae', 'algaeDensity', 'coralStyle', 'coralDensity',
    'spongeStyle', 'spongeDensity', 'bubblePattern', 'bubbleDensity', 'turtleVisits', 'lightStyle'];

  function needsRebuild(old, updated) {
    return geometryFields.some((key) => old[key] !== updated[key])
      || Object.keys(updated.stock).some((id) => old.stock[id] !== updated.stock[id])
      || old.decorations.length !== updated.decorations.length
      || old.decorations.some((item, index) => item.type !== updated.decorations[index].type);
  }

  function mount({ canvas, status, canFeed = () => true, maxRate = Infinity, editable = false }) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const resize = new ResizeObserver(start);
    let settings, location, scene, load, frame, alarm, lightTimer, previous, nextFrame;
    let callbacks = 0;
    let powerSaver = false;
    let diagnostics = false;
    let placement;
    let decorationIndex = null;
    let camera = { yaw: 0, pitch: 0, zoom: 1 };
    let lightPreview = 'auto';
    let panelLighting = null;
    let visible = false, failed = false, contextLost = false, closed = false;
    let generation = 0;
    const canRender = () => settings && (settings.enabled || panelLighting);

    function stop() {
      clearTimeout(lightTimer);
      alarm?.cancel();
      alarm = undefined;
      if (frame !== undefined) cancelAnimationFrame(frame);
      lightTimer = frame = previous = nextFrame = undefined;
      callbacks = 0;
    }

    function releaseScene() {
      stop();
      generation++;
      scene?.dispose();
      scene = undefined;
      diagnostics = false;
    }

    function fail(error) {
      if (contextLost) stop();
      else releaseScene();
      failed = true;
      status.hidden = false;
      console.warn('Could not start the 3D habitat.', error);
    }

    function clearFailure() {
      if (contextLost) return;
      failed = false;
      status.hidden = true;
    }

    function motion() {
      if (settings.motion === 'still' || reducedMotion.matches) return 0;
      return settings.motion === 'gentle' ? .54 : 1;
    }

    function refreshLight() {
      clearTimeout(lightTimer);
      const now = new Date();
      const phase = window.LastraWeather.moonCycle(now);
      const moon = .5 - .5 * Math.cos(phase * Math.PI * 2);
      const mode = panelLighting?.mode ?? lightPreview;
      const light = mode === 'auto' ? aquariumLight(settings, now, location)
        : { day: Number(mode === 'day'), twilight: 0 };
      scene.setLight({ ...light, moon }, panelLighting ?? settings);
      if (mode !== 'auto') return;
      const interval = 30_000;
      lightTimer = setTimeout(() => {
        refreshLight();
        requestPaint();
      }, interval - now.getTime() % interval);
    }

    function requestPaint() {
      if (!visible || document.hidden || !canRender() || !scene || failed || frame !== undefined) return;
      alarm?.cancel();
      frame = requestAnimationFrame(paint);
    }

    function frameRate() {
      return Math.min(maxRate, habitatFrameRate(settings.quality, powerSaver));
    }

    function schedulePaint() {
      const rate = frameRate();
      if (rate > 30 || typeof Animation === 'undefined' || nextFrame <= performance.now()) return requestPaint();
      const period = 1000 / rate;
      // An empty effect delivers one finish event on the target display refresh.
      // The tolerance matches the deadline check in paint (RAF timestamps are rounded).
      if (!alarm) {
        alarm = new Animation(new KeyframeEffect(canvas, [], { duration: period }), document.timeline);
        alarm.onfinish = () => {
          if (alarm.playState !== 'finished') return;
          alarm.cancel();
          paint(document.timeline.currentTime);
        };
      }
      alarm.play();
      alarm.startTime = nextFrame - period - 1;
    }

    function paint(now) {
      frame = undefined;
      if (!visible || document.hidden || !canRender() || !scene || failed) return;
      callbacks++;
      const speed = motion() || (scene.isFeeding() ? 1 : 0);
      if (speed && now + 1 < nextFrame) {
        schedulePaint();
        return;
      }
      const ratio = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      if (!ratio) return;
      if (Math.abs(Math.log(ratio / scene.ratio)) > .22) {
        releaseScene();
        start();
        return;
      }
      try {
        const interval = 1000 / frameRate();
        const elapsed = Math.min(.085, (now - (previous ?? now)) / 1000);
        const measure = window.LastraPanelMeasurement;
        const measuring = measure?.measuring();
        const started = measuring ? performance.now() : 0;
        const metrics = scene.draw(elapsed * speed, measuring, previous === undefined);
        if (measuring && metrics) measure.webgl('aquarium', settings.quality, now, now - previous, callbacks,
          powerSaver, canvas, performance.now() - started, metrics);
        callbacks = 0;
        previous = now;
        // Anchor to display frames and drop missed deadlines after a slow paint.
        nextFrame = Math.max(now - interval * .50, nextFrame ?? now) + interval;
      } catch (error) {
        fail(error);
        return;
      }
      if (speed && (motion() || scene.isFeeding())) schedulePaint();
      else previous = nextFrame = undefined;
    }

    function renderSettings() {
      return habitatRenderSettings(settings, powerSaver);
    }

    function start() {
      if (closed || !visible || document.hidden || !canRender() || failed || !canvas.clientHeight || !canvas.clientWidth) return;
      if (scene) {
        refreshLight();
        requestPaint();
        return;
      }
      if (load) return;
      const revision = generation;
      const isCurrent = () => !closed && visible && canRender() && revision === generation;
      const builder = settings.environment === 'aquarium'
        ? import('./aquarium-scene.mjs').then((module) => module.createAquarium)
        : import('./habitat-scene.mjs').then((module) => module.createLandHabitat);
      load = builder.then(async (create) => {
        if (!isCurrent()) return;
        const initial = settings;
        scene = await create(canvas, renderSettings(), isCurrent, { editable });
        if (scene && initial !== settings) {
          settings.decorations.forEach((item, index) => {
            if (JSON.stringify(item) !== JSON.stringify(initial.decorations[index])) scene.previewDecoration?.(index, item);
          });
        }
        scene?.configure(renderSettings());
        if (scene) refreshTextures();
        scene?.setCamera?.(camera);
        if (placement) scene?.previewDecoration?.(placement.index, placement.item);
        if (decorationIndex !== null) scene?.highlightDecoration?.(decorationIndex);
      }).catch((error) => {
        if (isCurrent()) fail(error);
      }).finally(() => {
        load = undefined;
        start();
      });
    }

    function configure(next) {
      const normalized = normalizeAquarium(next);
      const updated = { ...normalized, ...activeHabitat(normalized) };
      const rebuild = settings && needsRebuild(settings, updated);
      const changedMotion = settings?.motion !== updated.motion;
      if (!rebuild && scene && settings) {
        updated.decorations.forEach((item, index) => {
          if (JSON.stringify(item) !== JSON.stringify(settings.decorations[index])) scene.previewDecoration?.(index, item);
        });
      }
      settings = updated;
      placement = undefined;
      labelCanvas();
      if (rebuild || !canRender()) {
        releaseScene();
        clearFailure();
      } else if (changedMotion) stop();
      scene?.configure(renderSettings());
      if (scene) refreshTextures();
      start();
    }

    function refreshTextures() {
      const owner = scene;
      owner.setTextures(settings.texturesEnabled).then(() => {
        if (scene === owner) requestPaint();
      }).catch((error) => { if (scene === owner) console.warn('Could not update habitat textures.', error); });
    }

    function labelCanvas() {
      if (!settings || editable) return;
      canvas.tabIndex = settings.touch && !settings.plantsOnly ? 0 : -1;
      canvas.setAttribute('role', settings.touch && !settings.plantsOnly ? 'button' : 'img');
      const action = settings.environment === 'aquarium' ? 'Feed the aquarium' : settings.environment === 'paludarium' ? 'Feed the paludarium' : 'Attract animals';
      const label = settings.touch && !settings.plantsOnly ? action : ENVIRONMENTS[settings.environment];
      canvas.setAttribute('aria-label', window.LastraI18n.t(label));
    }

    document.addEventListener('lastra-language', labelCanvas);

    function feed(x, y) {
      if (!visible || !scene || failed || settings.plantsOnly || !settings.touch || !canFeed()) return;
      if (!scene.feed(x, y)) return;
      if (!motion() && frame === undefined) previous = undefined;
      nextFrame = undefined;
      requestPaint();
    }

    function feedAtCenter() {
      const bounds = canvas.getBoundingClientRect();
      feed(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    }

    if (!editable) {
      canvas.addEventListener('pointerdown', ({ button, clientX, clientY }) => {
        if (button === 0) feed(clientX, clientY);
      });
      canvas.addEventListener('keydown', (event) => {
        // Development layer of the land habitats' tracks and states, in the focusable `npm run dev` window.
        if (event.ctrlKey && event.shiftKey && (event.key === 'D' || event.key === 'd')) {
          event.preventDefault();
          diagnostics = scene?.setDiagnostics?.(!diagnostics) ?? false;
          requestPaint();
          return;
        }
        if (!settings?.touch || event.repeat || (event.key !== ' ' && event.key !== 'Enter')) return;
        event.preventDefault();
        feedAtCenter();
      });
    }
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      contextLost = true;
      generation++;
      fail('WebGL context lost');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      releaseScene();
      contextLost = false;
      clearFailure();
      start();
    });
    function motionChanged() {
      stop();
      start();
    }
    // A hidden editor or minimized deck should not keep a light timer or a pending frame.
    function visibilityChanged() {
      if (document.hidden) stop();
      else start();
    }
    document.addEventListener('visibilitychange', visibilityChanged);
    reducedMotion.addEventListener('change', motionChanged);
    window.addEventListener('pagehide', () => {
      closed = true;
      resize.disconnect();
      document.removeEventListener('visibilitychange', visibilityChanged);
      document.removeEventListener('lastra-language', labelCanvas);
      reducedMotion.removeEventListener('change', motionChanged);
      releaseScene();
    }, { once: true });

    return {
      configure,
      setPowerSaver(enabled) {
        if (powerSaver === enabled) return;
        powerSaver = enabled;
        stop();
        scene?.configure(renderSettings());
        start();
      },
      isUpdating: () => Boolean(load),
      setCamera(pose) {
        camera = pose;
        scene?.setCamera?.(camera);
        requestPaint();
      },
      setLightPreview(mode) {
        if (!editable || lightPreview === mode) return;
        lightPreview = mode;
        if (visible && scene && !failed) {
          refreshLight();
          requestPaint();
        }
      },
      previewPanelLighting(lighting) {
        panelLighting = lighting;
        if (settings && !canRender()) releaseScene();
        else start();
      },
      pickDecoration(x, y, padding) { return scene?.pickDecoration?.(x, y, padding); },
      decorationPlacement(grab, x, y) { return scene?.decorationPlacement?.(grab, x, y); },
      feedAtCenter,
      previewDecoration(index, item) {
        placement = { index, item };
        scene?.previewDecoration?.(index, item);
        requestPaint();
      },
      highlightDecoration(index) {
        if (decorationIndex === index) return;
        decorationIndex = index;
        scene?.highlightDecoration?.(index);
        requestPaint();
      },
      setLocation(value) {
        if (location?.latitude === value?.latitude && location?.longitude === value?.longitude) return;
        location = value;
        if (visible && scene && !failed) {
          refreshLight();
          requestPaint();
        }
      },
      setVisible(value) {
        if (visible === value) return;
        visible = value;
        if (visible) {
          clearFailure();
          resize.observe(canvas);
          start();
        } else {
          resize.disconnect();
          if (editable) releaseScene();
          else {
            generation++;
            stop();
          }
        }
      },
    };
  }

  window.LastraAquariumView = Object.freeze({ mount });
}
