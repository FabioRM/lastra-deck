// The same pigment and surface response are used for residents and their Settings portraits.
//
// Every vertex carries its tissue, up to two marking layers with their own colours, and a finish.
// Marks are drawn on the animal's resting pose, so they follow the bending of the body and tail. On legs,
// tails, antennae and perching feet the pattern runs along the part's own axis, measured from its joint,
// so bands and rings wrap round a curled tail or a leg at every point instead of slicing it lengthwise.
// A layer's pattern number also carries its scale: pattern * 3 + (0 fine, 1 medium, 2 coarse).
export const skinPatterns = ['plain', 'bands', 'stripes', 'chevrons', 'spots', 'flecks', 'rosettes', 'mask',
  'rings', 'reticulate', 'marbled', 'blotches', 'speckles', 'ocelli', 'saddles', 'dorsal', 'lateral', 'bars',
  'veins', 'radial', 'vermiculate', 'zigzag', 'belt', 'solid', 'flanks', 'flankBars', 'shellBands'];
export const tissue = { scale: 1, bare: 2, feather: 3, fur: 4, cuticle: 5, shell: 6, eye: 7, horn: 8, alien: 9 };
export const finishes = { none: 0, iridescent: 1, wet: 2, waxy: 3, velvet: 4, metallic: 5, glassy: 6, pearly: 7 };
// Mark layers drawn at each quality. A fragment costs the tissue detail plus one pattern per layer, never
// more than two; Eco keeps only the first layer, the one that identifies the species (it also stays with
// textures off), and skips the finer second one.
export const MARK_LAYERS = Object.freeze({ eco: 1, balanced: 2, high: 2 });
export const patternCode = (name, scale = 1) => {
  const index = Math.max(0, skinPatterns.indexOf(name));
  return index ? index * 3 + Math.max(0, Math.min(2, scale)) : 0;
};

const PATTERNS = /* glsl */`
    float coatHash(vec2 q) { return fract(sin(dot(mod(q,512.),vec2(67.27,139.43)))*17343.231); }
    float coatNoise(vec2 q) {
      vec2 cell=floor(q), f=fract(q); f=f*f*(3.-2.*f);
      return mix(mix(coatHash(cell),coatHash(cell+vec2(1.,0.)),f.x),
                 mix(coatHash(cell+vec2(0.,1.)),coatHash(cell+1.),f.x),f.y);
    }
    // Cellular distance: nearest jittered centre, for spots, rosettes, nets and rays.
    vec3 coatCells(vec2 q) {
      q.x+=.48*mod(floor(q.y),2.);
      vec2 cell=floor(q);
      vec2 centre=vec2(coatHash(cell),coatHash(cell+19.7))*.40+.30;
      vec2 offset=fract(q)-centre;
      return vec3(length(offset),atan(offset.y,offset.x),coatHash(cell+7.3));
    }
    float coatMark(float code, vec3 p) {
      if(code<.5) return 0.;
      float pattern=floor(code/3.+.001), size=mod(code,3.);
      float scale=size<.5 ? 1.55 : size<1.5 ? 1. : .62;
      vec2 q=vec2(p.x+.26*p.z, p.y+.68*abs(p.z));
      float warp=coatNoise(q*9.)-.5;
      float station=coatAxis.x;
      if(pattern<.5) return 0.;
      if(pattern<3.5) {
        float wave=pattern<1.5 ? p.x*29.+p.y*2.7 : pattern<2.5 ? p.z*34.+p.y*19. : p.x*25.-abs(p.z)*23.;
        return smoothstep(.34,.71,sin(wave*scale+2.6*warp));
      }
      if(pattern>6.5 && pattern<7.5) return smoothstep(.13,.21,p.x)*(1.-smoothstep(.41,.48,p.x))*.70;
      if(pattern<6.5) {
        vec3 cells=coatCells(q*(pattern<4.5 ? vec2(14.,21.) : pattern<5.5 ? vec2(25.,40.) : vec2(10.,17.))*scale);
        float r=cells.x+warp*.11;
        float dotMask=1.-smoothstep(.21,.32,r);
        return pattern<5.5 ? dotMask : dotMask*smoothstep(.09,.18,r);
      }
      if(pattern<8.5) return smoothstep(-.12,.12,sin(p.x*22.*scale+.6*warp));                      // rings
      if(pattern<9.5) { vec3 c=coatCells(q*vec2(12.,18.)*scale); return smoothstep(.30,.42,c.x+warp*.08); } // reticulate
      if(pattern<10.5) return smoothstep(.48,.62,coatNoise(q*5.*scale+warp*2.)+.35*coatNoise(q*13.*scale));  // marbled
      if(pattern<11.5) return smoothstep(.56,.66,coatNoise(q*3.2*scale+vec2(warp)));                    // blotches
      if(pattern<12.5) { vec3 c=coatCells(q*vec2(46.,70.)*scale); return 1.-smoothstep(.16,.26,c.x); } // speckles
      if(pattern<13.5) {                                                                               // ocelli
        vec3 c=coatCells(q*vec2(6.,9.)*scale);
        return max(1.-smoothstep(.10,.15,c.x), smoothstep(.17,.21,c.x)*(1.-smoothstep(.26,.31,c.x))*.85);
      }
      if(pattern<14.5) return smoothstep(.1,.8,coatAxis.y)*smoothstep(.15,.45,sin((.5-station)*19.*scale+warp*2.));  // saddles
      if(pattern<15.5) return smoothstep(.5,.91,coatAxis.y)*(1.-smoothstep(.14,.35,abs(coatAxis.z+warp*.04)));                               // dorsal stripe
      if(pattern<16.5) return smoothstep(.55,.9,abs(coatAxis.z))*(1.-smoothstep(.10,.29,abs(coatAxis.y+warp*.03)));      // lateral stripe
      if(pattern<17.5) return smoothstep(.55,.75,sin(p.x*34.*scale+warp));                             // bars
      if(pattern<18.5) {                                                                               // veins
        return 1.-smoothstep(.05,.18,min(abs(sin(atan(p.z,p.x+.05)*9.*scale)),abs(sin(length(p.xz)*30.*scale))));
      }
      if(pattern<19.5) { vec3 c=coatCells(q*vec2(8.,12.)*scale);                                       // radial rays
        return max(1.-smoothstep(.06,.10,c.x), (1.-smoothstep(.04,.12,abs(sin(c.y*3.)))) *(1.-smoothstep(.18,.34,c.x))); }
      if(pattern<20.5) return 1.-smoothstep(.04,.13,abs(coatNoise(q*7.*scale)-.5));                    // vermiculate
      if(pattern<21.5) return smoothstep(.3,.7,sin(p.x*26.*scale+abs(sin(p.z*30.*scale))*2.2+warp));  // zigzag
      if(pattern<22.5) return smoothstep(-.06,0.,p.x+.12)*(1.-smoothstep(0.,.06,p.x-.08));            // belt
      if(pattern>25.5) {
        // Five bands following the last whorl, ending at the white lip.
        float angle=atan(p.y-.324,p.x+.12001);
        float z=p.z/.077-angle/6.2831853;
        return (1.-smoothstep(.12,.25,abs(z-clamp(floor(z+.5),-2.,2.))));
      }
      if(pattern>23.5) {                                                                               // flanks
        // The sides between back and belly, crossed by upright bars, as on a red-eyed tree frog: the
        // flanks layer leaves the bars open and the flank bars layer paints them.
        float side=smoothstep(.02,.06,abs(p.z)-.85*max(0.,p.y-.13))*smoothstep(.03,.07,p.y);
        float bar=smoothstep(.55,.8,sin(p.x*30.*scale+warp*1.5));
        return pattern<24.5 ? side*(1.-bar) : side*bar;
      }
      return 1.;                                                                                        // solid
    }`;

export function shadeAnimalSurface(shader, textured = { value: 1 }) {
  shader.uniforms.habitatTextured = textured;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
    attribute vec4 habitatSurface;
    attribute vec4 habitatPigment;
    #ifndef HABITAT_VARIANT
    attribute vec4 habitatJoint;
    #endif
    varying vec3 coatPoint, coatPigment, coatPigmentB;
    varying vec4 coatSurface;
    varying vec3 coatAxis;
    varying float coatTint;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    coatPoint = position;
    // Along a leg, a tail, an antenna or a perching foot: distance from its joint, continuing from the
    // joint's place on the body. The serpent body, wings, fins and the snail's foot keep the body's axis.
    float coatJoint = habitatJoint.x;
    if (coatJoint == 1. || coatJoint == 3. || coatJoint == 5. || coatJoint == 7. || coatJoint == 9.)
      coatPoint.x = habitatJoint.y - (coatJoint == 3. && habitatDetail.x <= -1.
        ? -1. - habitatDetail.x : length(position - habitatJoint.yzw));
    float legArc=dot(floor(habitatPigment.xy/65536.),vec2(1.,256.));
    if(legArc>0.) coatPoint.x=habitatJoint.y-(legArc-1.)/4096.;
    coatPigment = mod(floor(habitatPigment.xyz/256.),256.)/255.;
    coatPigmentB = mod(habitatPigment.xyz,256.)/255.;
    float station = mod(habitatPigment.w,1024.)/1023.;
    float turn = mod(floor(habitatPigment.w/1024.),1024.)*.00613592315;
    // Interpolate the unit circle instead of crossing the seam through the belly.
    coatAxis = vec3(station,cos(turn),sin(turn));
    coatSurface = habitatSurface;
    coatTint = 0.;
    #ifdef HABITAT_VARIANT
      // Individuals differ a little: the markings sit a little differently and the tint varies.
      // The resting-gesture attribute carries the variant in its last channel: tint byte · 256 + shift byte.
      #ifdef ALIEN_CARRIAGE
      float variantTint = mod(floor(habitatIdle.w/64.),64.)/63.*.12-.06;
      float variantShift = mod(habitatIdle.w,64.)/63.*2.-1.;
      #else
      float variantTint = floor(habitatIdle.w/256.)/255.*.12-.06;
      float variantShift = mod(habitatIdle.w,256.)/255.*2.-1.;
      #endif
      coatPoint.xz += variantShift*vec2(.071,.043);
      coatTint = variantTint;
    #endif`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    uniform float habitatTextured;
    varying vec3 coatPoint, coatPigment, coatPigmentB;
    varying vec4 coatSurface;
    varying vec3 coatAxis;
    varying float coatTint;
    ${PATTERNS}`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      float skin=coatSurface.x;
      vec2 coatUV=vec2(coatPoint.x+.22*coatPoint.z,coatPoint.y+.72*abs(coatPoint.z));
      vec2 footprint=fwidth(coatUV);
      float pixel=max(footprint.x,footprint.y);
      float fine=(1.-smoothstep(.012,.065,pixel))*habitatTextured;
      float mottle=coatNoise(coatUV*16.);
      float detail=0.;
      if(skin<1.5) {
        vec2 scales=coatUV*vec2(39.,53.);
        scales.x+=.5*mod(floor(scales.y),2.);
        detail=1.-smoothstep(.32,.54,length(fract(scales)-.5));
      } else if(skin<2.5) detail=coatNoise(coatUV*74.);
      else if(skin<4.5) detail=coatNoise(vec2(coatUV.x*10.,coatUV.y*94.+coatUV.x*19.+mottle*2.));
      else detail=coatNoise(coatUV*57.);
      diffuseColor.rgb*=1.+coatTint+fine*(detail-.5)*.24+(mottle-.5)*.11*(.4+.6*habitatTextured);
      // The first layer identifies the species and stays with textures off; the second is finer detail.
      float fade=1.-smoothstep(.016,.09,pixel);
      float marks=coatMark(coatSurface.y,coatPoint)*fade;
      // On the small panel the five bands can be narrower than a pixel.
      // Resolve the outer bands together around the visible whorl at that scale.
      if(abs(coatSurface.y-${patternCode('shellBands').toFixed(1)})<.5) {
        float edge=abs(abs(coatPoint.z)-.163);
        marks+=(1.-fade)*.96*(1.-smoothstep(.022,.052,edge));
      }
      diffuseColor.rgb=mix(diffuseColor.rgb,coatPigment,marks*.86);
      #ifndef HABITAT_SINGLE_MARK
      float second=coatMark(coatSurface.z,coatPoint+vec3(.31,.17,.23))*fade*(.35+.65*habitatTextured);
      diffuseColor.rgb=mix(diffuseColor.rgb,coatPigmentB,second*.84);
      #endif
      float finish=coatSurface.w;
      float facing=abs(dot(normalize(vNormal),normalize(vViewPosition)));
      if(finish>.5 && finish<1.5) {
        // Structural colour: the hue shifts with the angle of view, as on a morpho or a jewel beetle.
        vec3 sheen=.5+.5*cos(6.2831*(vec3(.0,.33,.67)+facing*.9+coatPoint.x*1.3));
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.45+sheen*.75*max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)),.55*(1.-facing*.6));
      } else if(finish>3.5 && finish<4.5) diffuseColor.rgb*=.78+.22*facing;
      else if(finish>6.5) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.92,.95,1.),.22*(1.-facing));`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      float matte=skin<1.5 ? .64 : skin<2.5 ? .34 : skin<4.5 ? .90 : skin<5.5 ? .42 : skin<6.5 ? .62 : skin<7.5 ? .20 : .60;
      if(finish>1.5 && finish<2.5) matte=.16;
      else if(finish>2.5 && finish<3.5) matte=.95;
      else if(finish>3.5 && finish<4.5) matte=1.;
      else if(finish>4.5 && finish<5.5) matte=.28;
      else if(finish>5.5 && finish<6.5) matte=.08;
      else if(finish>.5 && finish<1.5) matte=.22;
      roughnessFactor=clamp(matte+.15*(detail-.5)*fine,.06,1.);`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      if(finish>4.5 && finish<5.5) metalnessFactor=.75;`);
}
