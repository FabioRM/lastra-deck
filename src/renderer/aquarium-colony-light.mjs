import * as THREE from '../../node_modules/three/build/three.module.js';

// Average tissue colours match the emissive materials. Bake only stationary
// colonies so a decoration dragged in the editor cannot leave a pool behind.
function tissueColour(x, z, kind) {
  const { lerp, smoothstep } = THREE.MathUtils;
  if (kind === 'red') return [.48,.14,.90];
  if (kind === 'leaf') {
    const blue = smoothstep(Math.sin(x*.53+z*.43),-.33,.75);
    return [.015,.67,lerp(.40,1,blue)];
  }
  const hue = Math.sin(x*.67+z*.41+1.3*Math.sin(z*.72));
  const blue = smoothstep(hue,-.91,.37), violet = smoothstep(hue,.48,.94);
  return [lerp(lerp(.016,.035,blue),.69,violet),lerp(lerp(.86,.40,blue),.055,violet),
    lerp(lerp(.61,1.10,blue),.94,violet)];
}

export function colonyLightMap(resources, uniforms, extent) {
  const sources = [], emitters = [];
  let texture;
  function add(x, z, radius, strength, kind = 'coral', y = 0) {
    sources.push({x,y,z,radius,strength,colour:Array.isArray(kind)?kind:tissueColour(x,z,kind)});
  }
  function bake(decorations=[]) {
    const all=sources.concat(decorations);
    emitters.length = 0;
    for (const {x, y, z, radius, strength, colour} of all) {
      emitters.push({position: new THREE.Vector3(x, y, z), color: new THREE.Color(...colour),
        power: strength * radius * 2.4, radius: radius * 1.65, visible: () => true});
    }
    let left=0, right=0, back=0, front=0;
    for (const {x,z,radius} of all) {
      left=Math.min(left,x-radius); right=Math.max(right,x+radius);
      back=Math.min(back,z-radius); front=Math.max(front,z+radius);
    }
    // Keep an unlit border for clamped lookups outside the planted area.
    left-=1; right+=1; back-=1; front+=1;
    if(extent) ({left,right,back,front}=extent);
    const width=all.length || extent ? Math.min(384,Math.ceil((right-left)*4)) : 1;
    const height=all.length || extent ? Math.min(192,Math.ceil((front-back)*4)) : 1;
    const dx=(right-left)/width, dz=(front-back)/height;
    if(texture && (texture.image.width!==width || texture.image.height!==height)) {
      texture.dispose();
      texture.image={width,height,data:new Uint8Array(width*height*4)};
    }
    const pixels=texture?.image.data ?? new Uint8Array(width*height*4);
    pixels.fill(0);
    for (const {x,z,radius,strength,colour} of all) {
      const startX=Math.max(0,Math.floor((x-radius-left)/dx)), endX=Math.min(width,Math.ceil((x+radius-left)/dx));
      const startZ=Math.max(0,Math.floor((z-radius-back)/dz)), endZ=Math.min(height,Math.ceil((z+radius-back)/dz));
      for (let j=startZ;j<endZ;j++) {
        const vz=(back+(j+.5)*dz-z)/radius;
        for (let i=startX;i<endX;i++) {
          const vx=(left+(i+.5)*dx-x)/radius;
          const falloff=Math.max(0,1-vx*vx-vz*vz);
          const flux=falloff*falloff*falloff*strength;
          const offset=(j*width+i)*4;
          for (let c=0;c<3;c++) pixels[offset+c]+=Math.round((255-pixels[offset+c])*flux*colour[c]);
        }
      }
    }
    if(!texture) {
      texture=resources.keep(new THREE.DataTexture(pixels,width,height));
      uniforms.habitatLightMap={value:texture};
      uniforms.habitatLightUV={value:new THREE.Vector4()};
    }
    texture.magFilter=texture.minFilter=THREE.LinearFilter;
    texture.needsUpdate=true;
    uniforms.habitatLightUV.value.set(1/(right-left),1/(front-back),-left/(right-left),-back/(front-back));
  }
  return {add,bake,emitters};
}
