import * as THREE from '../../node_modules/three/build/three.module.js';

// Filter a small procedural radiance panorama once. The result lights rough
// and glossy surfaces at different scales, including in image-free habitats.
export function habitatSkylight(scene,renderer,resources,upper,lower,canopy=0) {
  if(!renderer.extensions.has('EXT_color_buffer_float')) return;
  const width=128,height=64,data=new Float32Array(width*height*4);
  const sky=new THREE.Color(upper),ground=new THREE.Color(lower),sample=new THREE.Color();
  for(let y=0;y<height;y++) {
    const elevation=(y+.5)/height*Math.PI-Math.PI/2;
    for(let x=0;x<width;x++) {
      const azimuth=(x+.5)/width*Math.PI*2;
      const edge=canopy*(.55+.24*Math.cos(azimuth*3)+.19*Math.sin(azimuth*7));
      const open=THREE.MathUtils.smoothstep(elevation,edge-.16,edge+.22);
      sample.copy(ground).multiplyScalar(.41).lerp(sky,open);
      const patch=open*Math.max(0,Math.cos(azimuth+.64)*Math.cos(elevation-.50))**30;
      sample.multiplyScalar(.61+.40*open+patch*1.7);
      const index=(y*width+x)*4;
      sample.toArray(data,index);data[index+3]=1;
    }
  }
  const source=new THREE.DataTexture(data,width,height,THREE.RGBAFormat,THREE.FloatType);
  source.mapping=THREE.EquirectangularReflectionMapping;
  source.needsUpdate=true;
  const filter=new THREE.PMREMGenerator(renderer);
  try {scene.environment=resources.keep(filter.fromEquirectangular(source)).texture;}
  finally {filter.dispose();source.dispose();}
}
