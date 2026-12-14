import * as THREE from '../../node_modules/three/build/three.module.js';

// Camera motion affects projection only. The habitat keeps a fixed world
// width so the residents never navigate relative to a moving viewpoint.
export function habitatCamera(ratio,section) {
  const camera = new THREE.PerspectiveCamera(36, ratio, .12, 150);
  const eyeZ = 17.5, eyeY = section ? .91 : 4.8;
  const target = new THREE.Vector3(0, section ? .44 : 2.65, -5.2);
  camera.position.set(0, eyeY, eyeZ);
  camera.lookAt(target);
  const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * ratio;
  const visibleWidth = (z) => Math.max(.7, (eyeZ - z) * slope);
  const width = visibleWidth(0);
  function pan(elapsed) {
    camera.position.x = Math.sin(elapsed * .085) * Math.min(.60, width * .045);
    camera.lookAt(target);
  }
  return {camera,target,visibleWidth,width,pan};
}
