// The same pigment and surface response are used for residents and their Settings portraits.
export const skinPatterns = ['plain', 'bands', 'stripes', 'chevrons', 'spots', 'flecks', 'rosettes', 'mask'];
export const tissue = { scale: 1, bare: 2, feather: 3, fur: 4, cuticle: 5, shell: 6, eye: 7, horn: 8, alien: 9 };

export function shadeAnimalSurface(shader) {
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    attribute vec2 habitatSurface;
    attribute vec3 habitatPigment;
    varying vec3 coatPoint, coatPigment;
    varying vec2 coatSurface;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    coatPoint = position;
    coatPigment = habitatPigment;
    coatSurface = habitatSurface;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 coatPoint, coatPigment;
    varying vec2 coatSurface;
    float coatHash(vec2 q) { return fract(sin(dot(mod(q,512.),vec2(67.27,139.43)))*17343.231); }
    float coatNoise(vec2 q) {
      vec2 cell=floor(q), f=fract(q); f=f*f*(3.-2.*f);
      return mix(mix(coatHash(cell),coatHash(cell+vec2(1.,0.)),f.x),
                 mix(coatHash(cell+vec2(0.,1.)),coatHash(cell+1.),f.x),f.y);
    }
    float coatMark(float pattern, vec3 p) {
      vec2 q=vec2(p.x+.26*p.z, p.y+.68*abs(p.z));
      float warp=coatNoise(q*9.)-.5;
      if(pattern<.5) return 0.;
      if(pattern<3.5) {
        float wave=pattern<1.5 ? p.x*29.+p.y*2.7 : pattern<2.5 ? p.z*34.+p.y*19. : p.x*25.-abs(p.z)*23.;
        return smoothstep(.34,.71,sin(wave+2.6*warp));
      }
      if(pattern>6.5) return smoothstep(.13,.21,p.x)*(1.-smoothstep(.41,.48,p.x))*.70;
      vec2 cells=q*(pattern<4.5 ? vec2(14.,21.) : pattern<5.5 ? vec2(25.,40.) : vec2(10.,17.));
      cells.x+=.48*mod(floor(cells.y),2.);
      vec2 cell=floor(cells);
      vec2 center=vec2(coatHash(cell),coatHash(cell+19.7))*.40+.30;
      float r=length(fract(cells)-center)+warp*.11;
      float dotMask=1.-smoothstep(.21,.32,r);
      return pattern<5.5 ? dotMask : dotMask*smoothstep(.09,.18,r);
    }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float skin=coatSurface.x;
      vec2 coatUV=vec2(coatPoint.x+.22*coatPoint.z,coatPoint.y+.72*abs(coatPoint.z));
      vec2 footprint=fwidth(coatUV);
      float pixel=max(footprint.x,footprint.y);
      float fine=1.-smoothstep(.012,.065,pixel);
      float mottle=coatNoise(coatUV*16.);
      float detail=0.;
      if(skin<1.5) {
        vec2 scales=coatUV*vec2(39.,53.);
        scales.x+=.5*mod(floor(scales.y),2.);
        detail=1.-smoothstep(.32,.54,length(fract(scales)-.5));
      } else if(skin<2.5) detail=coatNoise(coatUV*74.);
      else if(skin<4.5) detail=coatNoise(vec2(coatUV.x*10.,coatUV.y*94.+coatUV.x*19.+mottle*2.));
      else detail=coatNoise(coatUV*57.);
      diffuseColor.rgb*=1.+fine*(detail-.5)*.24+(mottle-.5)*.11;
      float marks=coatMark(coatSurface.y,coatPoint)*(1.-smoothstep(.016,.09,pixel));
      diffuseColor.rgb=mix(diffuseColor.rgb,coatPigment,marks*.80);`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float matte=skin<1.5 ? .64 : skin<2.5 ? .34 : skin<4.5 ? .90 : skin<5.5 ? .42 : skin<6.5 ? .62 : skin<7.5 ? .20 : .60;
      roughnessFactor=clamp(matte+.15*(detail-.5)*fine,.12,1.);`);
}
