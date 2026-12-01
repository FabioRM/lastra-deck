import * as THREE from '../../node_modules/three/build/three.module.js';

// Scatter only the brightest parts of the underwater scene. Two small light buffers
// keep the coloured fringe of a fin distinct from the soft halo around a coral colony.
export function makeAquariumBloom(renderer, resources, quality) {
  const type = renderer.extensions.has('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const target = (depthBuffer) => resources.keep(new THREE.WebGLRenderTarget(1, 1, {
    type, depthBuffer, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  }));
  const frame = target(true), near = target(false), far = target(false);
  const quad = resources.keep(new THREE.BufferGeometry());
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const vertexShader = /* glsl */`
    varying vec2 coord;
    void main() {
      coord=position.xy*.5+.5;
      gl_Position=vec4(position.xy,0.,1.);
    }
  `;
  const material = (uniforms, fragmentShader) => resources.keep(new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader: 'varying vec2 coord;\n' + fragmentShader,
    depthWrite: false, depthTest: false, blending: THREE.NoBlending,
  }));
  const footprint = { value: new THREE.Vector2() }, spread = { value: new THREE.Vector2() };
  const extract = material({ source: { value: frame.texture }, footprint }, /* glsl */`
    uniform sampler2D source;
    uniform vec2 footprint;
    vec3 bright(vec2 offset) {
      vec3 c=texture2D(source,coord+offset).rgb;
      float peak=max(max(c.r,c.g),c.b);
      return c*smoothstep(.32,.93,peak)*min(1.,3./max(.001,peak));
    }
    void main() {
      gl_FragColor=vec4(.25*(bright(footprint)+bright(-footprint)
                        +bright(vec2(footprint.x,-footprint.y))+bright(vec2(-footprint.x,footprint.y))),1.);
    }
  `);
  const tent = /* glsl */`
    vec3 scatter(sampler2D source, vec2 radius) {
      return texture2D(source,coord).rgb*.25
        + .1875*(texture2D(source,coord+radius).rgb+texture2D(source,coord-radius).rgb
          +texture2D(source,coord+vec2(radius.x,-radius.y)).rgb+texture2D(source,coord+vec2(-radius.x,radius.y)).rgb);
    }
  `;
  const diffuse = material({ source: { value: near.texture }, spread }, /* glsl */`
    uniform sampler2D source;
    uniform vec2 spread;
    ${tent}
    void main() { gl_FragColor=vec4(scatter(source,spread*1.6),1.); }
  `);
  const amount = { value: 0 };
  const composite = material({
    source: { value: frame.texture }, nearGlow: { value: near.texture }, farGlow: { value: far.texture }, spread, amount,
  }, /* glsl */`
    uniform sampler2D source, nearGlow, farGlow;
    uniform vec2 spread;
    uniform float amount;
    ${tent}
    void main() {
      vec3 sceneColour=texture2D(source,coord).rgb;
      vec3 airlight=.72*scatter(nearGlow,spread*.94)+1.08*scatter(farGlow,spread*3.2);
      gl_FragColor=vec4(sceneColour+amount*airlight,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `);
  const screen = new THREE.Mesh(quad, extract);
  screen.frustumCulled = false;
  const camera = new THREE.Camera();
  return {
    resize(w, h) {
      const step = quality === 'eco' ? 4 : 3;
      const nw = Math.max(1, Math.ceil(w/step)), nh = Math.max(1, Math.ceil(h/step));
      frame.setSize(w,h);
      near.setSize(nw,nh);
      far.setSize(Math.max(1,Math.ceil(nw/4)),Math.max(1,Math.ceil(nh/4)));
      footprint.value.set(.25/nw,.25/nh);
      spread.value.set(1/nw,1/nh);
    },
    draw(scene, view, strength) {
      amount.value = Math.min(1, strength);
      renderer.setRenderTarget(frame);
      renderer.render(scene,view);
      renderer.setRenderTarget(near);
      screen.material = extract;
      renderer.render(screen,camera);
      renderer.setRenderTarget(far);
      screen.material = diffuse;
      renderer.render(screen,camera);
      renderer.setRenderTarget(null);
      screen.material = composite;
      renderer.render(screen,camera);
    },
  };
}
