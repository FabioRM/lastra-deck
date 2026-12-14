import * as THREE from '../../node_modules/three/build/three.module.js';

// Capture the real bank from the reflected eye. Ripples sample this view at
// the display frame rate; the much slower motion on shore needs fewer captures.
export function poolMirror(resources, uniforms, water, front, quality) {
  const width = {eco: 384, balanced: 640, high: 960}[quality] ?? 640;
  const target = resources.keep(new THREE.WebGLRenderTarget(1,1));
  const camera = new THREE.PerspectiveCamera();
  const direction = new THREE.Vector3(), up = new THREE.Vector3(0,1,0);
  const plane = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const projection = new THREE.Matrix4();
  uniforms.poolMirrorMap = {value: target.texture};
  uniforms.poolMirrorProjection = {value: projection};
  let lastCapture = -Infinity;
  return (renderer, scene, view, forceCapture, powerSaver = false) => {
    const level = uniforms.habitatWaterLevel.value;
    if (view.position.y <= level) return;
    const now = performance.now();
    const w = Math.min(width, renderer.domElement.width, powerSaver ? 384 : Infinity);
    const h = Math.max(1, Math.min(renderer.domElement.height, Math.round(w / view.aspect)));
    if (!forceCapture && now-lastCapture < (powerSaver ? 180 : 60) && target.width === w && target.height === h) return;
    target.setSize(w,h);
    lastCapture = now;
    view.updateMatrixWorld();
    camera.position.copy(view.position);
    camera.position.y = 2*level-camera.position.y;
    view.getWorldDirection(direction).reflect(up).add(camera.position);
    camera.up.set(0,1,0).applyQuaternion(view.quaternion).reflect(up);
    camera.lookAt(direction);
    camera.updateMatrixWorld();
    camera.projectionMatrix.copy(view.projectionMatrix);
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);

    // Replace the near plane with the waterline so submerged fish and roots
    // cannot appear in the reflection, even when the editor camera orbits.
    plane.set(up,-level).applyMatrix4(camera.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    corner.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(view.projectionMatrixInverse);
    clip.multiplyScalar(2/clip.dot(corner));
    const m = camera.projectionMatrix.elements;
    m[2]=clip.x; m[6]=clip.y; m[10]=clip.z+1; m[14]=clip.w;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();

    const previous = renderer.getRenderTarget();
    const shadows = renderer.shadowMap;
    const autoUpdate = shadows.autoUpdate, needsUpdate = shadows.needsUpdate;
    water.visible = front.visible = false;
    shadows.autoUpdate = shadows.needsUpdate = false;
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
    } finally {
      renderer.setRenderTarget(previous);
      shadows.autoUpdate = autoUpdate;
      shadows.needsUpdate = needsUpdate;
      water.visible = front.visible = true;
    }
  };
}

// Height and its two horizontal derivatives. The mesh and its lighting sample
// the same wave packets, including the delay between impact and the outer pool.
export const cascadeWaves = `
  uniform vec2 habitatCascade;
  uniform float habitatTime, fallStrength;
  vec3 cascadeWave(vec2 p) {
    vec2 delta = (p - habitatCascade) * vec2(.83, 1.);
    float r = sqrt(dot(delta, delta) + .0225);
    if (r >= 6.) return vec3(0.);
    vec2 direction = delta / r * vec2(.83, 1.);
    float travel = r - 1.65 * habitatTime;
    float phase = travel * 4.9;
    float second = travel * 7.6 + 1.7;
    float envelope = fallStrength * .051 * exp(-.52 * r);
    float fade = 1. - smoothstep(4., 6., r);
    float shape = sin(phase) + .38 * sin(second);
    float slope = 4.9 * cos(phase) + 2.888 * cos(second) - .52 * shape;
    float edge = clamp((r - 4.) * .5, 0., 1.);
    return vec3(envelope * fade * shape,
      direction * envelope * (fade * slope - 3. * edge * (1. - edge) * shape));
  }
`;

const waterNoise = `
  float waterHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * .1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float waterNoise(vec2 p) {
    vec2 cell = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(waterHash(cell), waterHash(cell+vec2(1.,0.)), f.x),
               mix(waterHash(cell+vec2(0.,1.)), waterHash(cell+1.), f.x), f.y);
  }
`;

// Three adjacent rivulets share a draw call. Each leaves a different notch in
// the lip, pinches in free fall and spreads over the lower shelf.
export function fallingWater({ scene, resources, uniforms }, path, strength) {
  const positions = [], coords = [], indices = [];
  const columns = 8, rows = 44;
  const jets = [[-.38, .52], [.03, .44], [.39, .21]];
  for (const [j, [offset, width]] of jets.entries()) {
    const first = positions.length / 3;
    for (let row = 0; row <= rows; row++) {
      const t = row / rows, p = path.getPointAt(t);
      const shelf = Math.exp(-((t-.58)**2)/.013);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const cross = (u-.5)*width*(1.23-.30*t+.44*shelf);
        const x = offset*(1.+.27*t) + cross + .07*Math.sin(5.1*t+j);
        positions.push(p.x+x, p.y+.045*Math.cos(4*x+t*3)*(1.-t),
          p.z + .085*Math.sin(4.5*t+j) + .035*Math.cos(7*u+j));
        coords.push(u,t,j);
        if (row < rows && col < columns) {
          const a = first + row*(columns+1) + col, b = a+columns+1;
          indices.push(a,b,a+1,b,b+1,a+1);
        }
      }
    }
  }
  const geometry = resources.keep(new THREE.BufferGeometry());
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('jetCoord',new THREE.Float32BufferAttribute(coords,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = resources.keep(new THREE.MeshPhysicalMaterial({
    color: '#b2c5bd', roughness: .18, metalness: 0, clearcoat: .48, clearcoatRoughness: .14,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
  }));
  material.userData.habitatFinish = 'water';
  material.onBeforeCompile = shader => {
    shader.uniforms.habitatTime = uniforms.habitatTime;
    shader.vertexShader = 'attribute vec3 jetCoord; varying vec3 jet; uniform float habitatTime;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        jet = jetCoord;
        float run = jet.y * 11. - 4.2 * habitatTime + jet.z * 2.3;
        float fold = sin(run + jet.x * 4.) + .42 * sin(1.63 * run - jet.x * 6.);
        transformed.z += .032 * fold;
        transformed.x += (.025 + .042*jet.y) * sin(run*.71 + jet.z)
          + (jet.x-.5)*.064*fold*jet.y;`);
    shader.fragmentShader = 'varying vec3 jet; uniform float habitatTime;\n' + waterNoise + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Along-stream coordinates stretch as the film accelerates off the lip.
        float travel = sqrt(.045+jet.y)*4.3 - habitatTime*1.65;
        vec2 st = vec2(jet.x * 3.4 + jet.z*13., travel);
        float fold = waterNoise(st + vec2(0., .62*waterNoise(st*1.9)));
        float lace = waterNoise(st*vec2(3.1,4.7) + fold);
        float edges = min(jet.x, 1.-jet.x);
        float edge = smoothstep(.015,.12, edges + (.12+.15*jet.y)*(fold-.5));
        float air = smoothstep(.51,.89, .65*fold+.35*lace+.13*jet.y);
        diffuseColor.rgb = mix(vec3(.12,.21,.17), vec3(.82,.89,.84), air);
        float landing = 1.-smoothstep(.97,1.,jet.y);
        diffuseColor.a = edge * landing * (.17+.58*air+.14*lace);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Follow the moving folds rather than the rest normals of the ribbon.
        normal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));`);
  };
  const fall = new THREE.Mesh(geometry,material);
  fall.name = 'Paludarium waterfall';
  fall.renderOrder = 1;
  scene.add(fall);

  // Ballistic droplets start across the wet footprint and vanish at re-entry.
  // All trajectories use the scene clock; pausing motion freezes the splash too.
  const count = strength < .5 ? 12 : 46;
  const drops = resources.keep(new THREE.IcosahedronGeometry(1,0));
  const seeds = new Float32Array(count*3);
  for (let i=0;i<count;i++) seeds.set([(i*.618034)%1,(i*.754878+.19)%1,(i*.569840+.37)%1],i*3);
  drops.setAttribute('splashSeed',new THREE.InstancedBufferAttribute(seeds,3));
  const dropMaterial = resources.keep(new THREE.MeshStandardMaterial({
    color: '#c4dbd3', roughness: .2, transparent: true, opacity: .68, depthWrite: false,
  }));
  dropMaterial.userData.habitatFinish = 'water';
  dropMaterial.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'attribute vec3 splashSeed; uniform float habitatTime, fallStrength;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float flight = habitatTime*(1.15+.81*splashSeed.y)+splashSeed.x;
        float age = fract(flight);
        float angle = 6.28318 * fract(splashSeed.z + floor(flight)*.381966);
        vec2 dir = vec2(cos(angle),sin(angle));
        float size = (.013+.023*splashSeed.y)*sin(3.14159*age)*fallStrength;
        transformed *= vec3(size,size*1.35,size);
        transformed.xz += vec2((splashSeed.x-.5)*1.12,0.) + dir*(.12+age*(.30+.54*splashSeed.z))*fallStrength;
        transformed.y += 4.*age*(1.-age)*(.085+.34*splashSeed.z)*fallStrength;`);
  };
  const spray = new THREE.InstancedMesh(drops,dropMaterial,count);
  spray.position.copy(path.getPointAt(1));
  spray.position.y = uniforms.habitatWaterLevel.value;
  spray.boundingSphere = new THREE.Sphere(new THREE.Vector3(),2);
  spray.name = 'Waterfall spray';
  spray.renderOrder = 3;
  scene.add(spray);
}
