import * as THREE from '../../node_modules/three/build/three.module.js';

// Periodic, linear relief channels. Mipmaps filter small scales and feather barbs
// when a resident recedes into the scene. The body colour remains species-specific.
export function makeSurfaceTiles(resources) {
  const size=128, tissue=new Uint8Array(size*size*4), terrain=new Uint8Array(tissue.length);
  const tau=Math.PI*2;
  const byte=v=>Math.round(255*Math.max(0,Math.min(1,v)));
  const lattice=(x,y,n)=>{
    const hash=Math.imul(x%n+32771,374761393)^Math.imul(y%n+73,668265263);
    return ((Math.imul(hash^(hash>>>13),1274126177)>>>0)/4294967296);
  };
  function noise(x,y,n) {
    const ix=Math.floor(x*n),iy=Math.floor(y*n);
    const tx=x*n-ix,ty=y*n-iy,u=tx*tx*(3-2*tx),v=ty*ty*(3-2*ty);
    const a=lattice(ix,iy,n)*(1-u)+lattice(ix+1,iy,n)*u;
    const b=lattice(ix,iy+1,n)*(1-u)+lattice(ix+1,iy+1,n)*u;
    return a+(b-a)*v;
  }
  for(let j=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=(i+.5)/size,y=(j+.5)/size,k=4*(j*size+i);
    const broad=noise(x,y,5),grain=noise(x,y,47),pore=noise(x,y,23);
    const row=Math.floor(8*y), sx=(x*9+.5*(row%2))%1-.5, sy=(8*y)%1;
    const rim=Math.exp(-((sy-.20-.72*sx*sx*2)**2)/.012);
    const fibre=.5+.5*Math.sin(tau*(y*19+x*3)+2.2*Math.sin(tau*x)+broad*2.7);
    const vein=Math.cos(tau*(y*7+.82*Math.abs(Math.sin(tau*x))))*.5+.5;
    tissue[k]=byte(.66-.46*rim+.18*(grain-.5));
    tissue[k+1]=byte(.22+.52*pore+.22*grain-.15*Math.max(0,.45-broad));
    tissue[k+2]=byte(.18+.64*fibre+.18*grain);
    tissue[k+3]=byte(.35+.37*vein**3+.24*pore);
    terrain[k]=byte(.08+.45*broad+.31*pore+.16*grain);
    terrain[k+1]=byte(.12+.48*fibre+.25*broad+.15*grain);
    terrain[k+2]=byte(.23+.37*broad+.33*vein**6+.07*grain);
    terrain[k+3]=byte(.12+.35*broad+.26*pore+.27*(.5+.5*Math.cos(tau*(3*x-5*y)+3*broad))**3);
  }
  function tile(data,name) {
    const map=resources.keep(new THREE.DataTexture(data,size,size,THREE.RGBAFormat));
    map.name=name; map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.magFilter=THREE.LinearFilter; map.minFilter=THREE.LinearMipmapLinearFilter;
    map.generateMipmaps=true; map.needsUpdate=true;
    return map;
  }
  return {surfaceTile:tile(terrain,'Mineral, fibre, veins and water'),tissueTile:tile(tissue,'Scales, skin, plumage and shell')};
}

const channels={stone:'r', sediment:'r', grain:'r', wood:'g', leaf:'b', crystal:'a', water:'a',
  cloud:'r', glass:'a', particle:'a', fish:'r', skin:'g', shell:'a', coat:'b', feather:'b', brushed:'g'};
const tissues=new Set(['animal','fish','skin','shell','coat','feather']);
const scale={cloud:.10,glass:2.5,water:.76,particle:1,wood:1.75,leaf:1.65,animal:2.15,fish:2.3,feather:1.35,brushed:2.4};
const main=/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/;

// Install once, after scenery and residents have been constructed. Keep the
// existing deformation and lighting hooks, including their dynamic cache keys.
export function sceneSurfaceTextures(scene,clock,accept = () => true) {
  const materials=new Map(), landscape={value:null}, animal={value:null};
  scene.traverse(node=>{
    if(!node.isMesh && !node.isPoints && !node.isLine) return;
    for(const material of Array.isArray(node.material)?node.material:[node.material]) {
      if(!material || !accept(material) || !material.isMeshStandardMaterial && !material.isShaderMaterial && !material.isLineBasicMaterial) continue;
      const kind=material.userData.habitatFinish ?? (node.isPoints?'particle':material.transparent?'glass':'grain');
      if(!materials.has(material)) materials.set(material,kind);
    }
  });
  for(const [material,kind] of materials) {
    const custom=material.isShaderMaterial, tile=tissues.has(kind)?animal:landscape;
    const sampler=tissues.has(kind)?'residentReliefTile':'habitatReliefTile';
    const original=material.onBeforeCompile, key=material.customProgramCacheKey;
    // The Three.js default key reads this.onBeforeCompile, which we're wrapping.
    const originalKey=key===THREE.Material.prototype.customProgramCacheKey ? ()=>original.toString() : ()=>key.call(material);
    material.customProgramCacheKey=()=>originalKey()+'|finish:'+kind+':'+Boolean(tile.value);
    material.onBeforeCompile=function(shader,renderer) {
      const visiblePass=Boolean(shader.fragmentShader);
      original.call(this,shader,renderer);
      if(!tile.value || !visiblePass) return;
      shader.uniforms[sampler]=tile;
      shader.uniforms.habitatFinishClock=clock;
      const factor=(scale[kind] ?? 2).toFixed(2);
      let coords='(reliefPoint.xy+vec2(.41,.69)*reliefPoint.z)*'+factor;
      if(kind==='water') coords+=' + vec2(.021,-.077)*habitatFinishClock';
      if(kind==='particle') coords='gl_PointCoord';
      if(kind==='cloud') coords+=' + vec2(.002,0.)*habitatFinishClock';
      shader.vertexShader='varying vec3 reliefPoint;\n'+shader.vertexShader.replace(main,m=>m+'\nreliefPoint=position;');
      shader.fragmentShader='varying vec3 reliefPoint; uniform sampler2D '+sampler+
        '; uniform float habitatFinishClock;\n'+shader.fragmentShader;
      const sample='texture2D('+sampler+','+coords+')';
      if(custom) {
        const strength=kind==='cloud'?'.11':kind==='glass'?'.16':'.32';
        const colour='gl_FragColor.rgb*=1.+('+sample+'.'+channels[kind]+'-.5)*'+strength+';\n';
        const tone='#include <tonemapping_fragment>';
        if(shader.fragmentShader.includes(tone)) shader.fragmentShader=shader.fragmentShader.replace(tone,colour+tone);
        else shader.fragmentShader=shader.fragmentShader.replace(/}\s*$/,colour+'}');
      } else {
        const height=kind==='animal' ? 'coatSurface.x<1.5 ? reliefTex.r : coatSurface.x<2.5 ? reliefTex.g : coatSurface.x<4.5 ? reliefTex.b : reliefTex.a'
          : 'reliefTex.'+channels[kind];
        shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\nvec4 reliefTex='+sample+'; float materialRelief=('+height+')-.5; diffuseColor.rgb*=1.+materialRelief*.40;')
          .replace('#include <lights_physical_fragment>','roughnessFactor=clamp(roughnessFactor-materialRelief*.18,.05,1.);\n#include <lights_physical_fragment>');
      }
    };
  }
  return maps=>{
    landscape.value=maps.surfaceTile ?? null; animal.value=maps.tissueTile ?? null;
    for(const material of materials.keys()) {
      // Three stores a material's uniforms separately from its cached programs.
      // Drop the former variants together so restoring a program also rebinds
      // its samplers, including foliage photos and shadow-map samplers.
      material.dispose();
      material.needsUpdate=true;
    }
  };
}
