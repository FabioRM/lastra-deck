import * as THREE from '../../node_modules/three/build/three.module.js';

// Soft contact shadows: one darkened ellipse on the ground under each animal. They keep small
// residents anchored to the floor when the sun is high, the light is diffuse or a shadow map is
// too coarse to show them, and they fade as an animal climbs, flies or swims away from the bed.
export function makeContactShadows(scene, resources, count, { strength = .5, far = 45 } = {}) {
  const geometry = resources.keep(new THREE.PlaneGeometry(1, 1));
  geometry.rotateX(-Math.PI / 2);
  const material = resources.keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { contactStrength: { value: strength }, contactFar: { value: far } },
    vertexShader: /* glsl */`
      varying vec2 contactUv;
      varying float contactOpacity;
      varying float contactDepth;
      void main() {
        contactUv = uv;
        contactOpacity = 1.;
        #ifdef USE_INSTANCING_COLOR
          contactOpacity = instanceColor.r;
        #endif
        vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.);
        contactDepth = -view.z;
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float contactStrength;
      uniform float contactFar;
      varying vec2 contactUv;
      varying float contactOpacity;
      varying float contactDepth;
      void main() {
        float radius = length(contactUv - .5) * 2.;
        float core = pow(1. - smoothstep(0., 1., radius), 1.7);
        float alpha = core * contactOpacity * contactStrength * (1. - smoothstep(contactFar * .45, contactFar, contactDepth));
        if (alpha < .003) discard;
        gl_FragColor = vec4(0., 0., 0., alpha);
      }
    `,
  }));
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = 'Contact shadows';
  mesh.userData.contactShadows = true;
  scene.add(mesh);
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), tilt = new THREE.Quaternion(), size = new THREE.Vector3();
  const place = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    mesh,
    // Length runs along the animal's heading (local x), width across it. With the ground's normal the
    // shadow lies along a slope, such as the curve of the back wall, instead of cutting into it.
    set(index, x, y, z, yaw, length, width, opacity, normal) {
      turn.setFromAxisAngle(up, yaw);
      if (normal) turn.premultiply(tilt.setFromUnitVectors(up, normal));
      matrix.compose(place.set(x, y, z), turn, size.set(Math.max(.02, length) * 2, 1, Math.max(.02, width) * 2));
      mesh.setMatrixAt(index, matrix);
      mesh.instanceColor.setX(index, Math.max(0, Math.min(1, opacity)));
    },
    hide(index) { mesh.instanceColor.setX(index, 0); },
    commit() {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor.needsUpdate = true;
    },
    setStrength(value) { material.uniforms.contactStrength.value = value; },
    setVisible(visible) { mesh.visible = visible; },
  };
}
