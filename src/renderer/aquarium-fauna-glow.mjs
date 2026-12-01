// The mask is evaluated on the same surface as the animal's daylight markings.
export function addFaunaEmission(shader, uniforms, emission) {
  shader.uniforms.faunaNight = uniforms.tankNight;
  shader.fragmentShader = 'uniform float faunaNight;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */`
    #include <emissivemap_fragment>
    if (faunaNight>0.) {
      ${emission}
    }
  `);
}
