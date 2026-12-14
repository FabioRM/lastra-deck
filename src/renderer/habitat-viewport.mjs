import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeAquariumPreviewCamera } from './aquarium-preview-camera.mjs';
import { positionDecoration } from './aquarium-decorations.mjs';

const PIXEL_BUDGET = { eco: 670_000, balanced: 1_430_000, high: 2_350_000 };

export function habitatViewport(canvas, renderer, camera, bloom, quality, onResize) {
  let lastWidth, lastHeight, lastPixelWidth, lastBudget;
  return (powerSaver = false) => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return false;
    const pixelWidth = Math.max(1, Math.round(canvas.getBoundingClientRect().width * window.devicePixelRatio));
    const budget = powerSaver ? 460_800 : PIXEL_BUDGET[quality];
    if (w !== lastWidth || h !== lastHeight || pixelWidth !== lastPixelWidth || budget !== lastBudget) {
      lastBudget = budget;
      lastWidth = w;
      lastHeight = h;
      lastPixelWidth = pixelWidth;
      const resolution = Math.min(pixelWidth / w, 1.6, Math.sqrt(budget / (w*h)));
      const renderWidth = Math.max(1, Math.round(w*resolution)), renderHeight = Math.max(1, Math.round(h*resolution));
      renderer.setSize(renderWidth, renderHeight, false);
      bloom.resize(renderWidth, renderHeight, powerSaver);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      onResize?.(renderWidth, renderHeight);
    }
    return true;
  };
}

export function habitatPlacement({ editable, canvas, scene, camera, target, decorations, items, width, floorAt, resources, renderer, shadeDecorations }) {
  const previewCamera = editable ? makeAquariumPreviewCamera(canvas, camera, target, decorations, width, floorAt) : null;
  const bounds = new THREE.Box3();
  const size = new THREE.Vector3();
  let halo, highlighted;
  function highlightDecoration(index) {
    highlighted = index;
    const object = decorations[index];
    if (!object) {
      if (halo) halo.visible = false;
      return;
    }
    if (!halo) {
      const geometry = resources.keep(new THREE.RingGeometry(.93, 1, 60).rotateX(-Math.PI / 2));
      const material = resources.keep(new THREE.MeshBasicMaterial({
        color: '#a6ffeb', transparent: true, opacity: .83, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
      }));
      halo = new THREE.Mesh(geometry, material);
      halo.renderOrder = 28;
      scene.add(halo);
    }
    bounds.setFromObject(object).getSize(size);
    halo.visible = true;
    halo.position.copy(object.position);
    halo.position.y += .17;
    halo.scale.set(Math.max(.82, size.x * .64), 1, Math.max(.66, size.z * .64));
  }
  return {
    setCamera: previewCamera?.setView, pickDecoration: previewCamera?.pick, decorationPlacement: previewCamera?.placement,
    highlightDecoration,
    previewDecoration(index, item) {
      const object = decorations[index];
      if (!object || items[index].type !== item.type) return;
      positionDecoration(object, item, floorAt, width);
      shadeDecorations?.(object);
      if (renderer.shadowMap.enabled) renderer.shadowMap.needsUpdate = true;
      if (index === highlighted) highlightDecoration(index);
    },
  };
}
