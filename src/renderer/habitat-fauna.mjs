import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeHabitatAnimalGeometry } from './habitat-animal-geometry.mjs';
import { MARK_LAYERS, shadeAnimalSurface } from './habitat-animal-surface.mjs';
import { bodyFootprint, habitatBack, habitatLocomotion, HOVER_TILT, TRAIL_BODIES } from './habitat-locomotion.mjs';
import { furnitureSupports, habitatSupports } from './habitat-supports.mjs';
import { plantFeet } from './habitat-footing.mjs';
import { makeContactShadows } from './habitat-contact-shadows.mjs';
import { fannedFold, GESTURE_GLSL, GESTURE_KINDS, stepGesture } from './habitat-gestures.mjs';
import { makeHabitatTraces } from './habitat-traces.mjs';
import { makeSilkSleeves } from './habitat-vivarium.mjs';
import { makeHabitatWebs } from './habitat-webs.mjs';
import { alienTraces } from './habitat-alien-traces.mjs';
import { burrowSilk } from './habitat-terrarium.mjs';
import { alienVariant, RESPONSE_GLSL, PIGMENT_GLSL } from './habitat-alien-response.mjs';
import { ALIEN_CARRIAGE_GLSL, alienPetal, packCarriage } from './habitat-alien-motion.mjs';

// A chameleon (13) holds its prehensile tail coiled as it climbs instead of swinging it like a lizard. A
// tortoise (23) lifts each foot high and clear of the litter and the stones as it carries it forward. A
// cricket (25) loads its long hind legs in a crouch before each jump and sinks into each landing; the alien
// trilobites (27) bow along their hinged plates to the ground under them, and the ribbon worms (28) lie along
// it from head to tail.
const animationStyles={crab:1,turtle:2,newt:3,fish:4,catfish:4,shrimp:5,orb:6,petal:7,hummingbird:8,firefly:10,chameleon:13,tortoise:23,cricket:25,
  trilobe:27,ribbon:28};
// Species with a style of their own rather than their form's: the vivarium's poison frogs, and the
// rainforest's Amazonian poison frog, land on their forelegs and gather their legs after each hop (style 11,
// the LANDER of the locomotion); its salamanders
// and the fire skink swing their trunk from side to side as they walk, as does the terrarium's
// blue-tongued skink on its short legs (style 12); the terrarium's jerboa
// and kangaroo rat hop on their hind legs alone (style 14); the green python and the emerald tree boa move
// like a concertina, gripping with their bends (style 15, the CONCERTINA of the locomotion); the vivarium's
// snails and the rainforest's tree snail feel their way with their eye stalks only while they glide, and their heavy shells swing round
// after the foot in a turn (style 16); the alien orchid ray beats its fins as a manta does, a wave running
// out along them to the margin (style 17), and the glacier
// bloomwing's pointed tips flex on the upstroke (style 18); the rainforest's butterflies rest with their
// wings closed upright over the back (style 19), and the comet moth's long tails lag behind its turns
// (style 29); the terrarium's harvester ant feels its way with its antennae and swings them round before
// it turns (style 31), as does the vivarium's weaver ant; the rainforest's emerald scarab keeps its rigid
// shell still at rest, neither breathing with its back nor shaking it as it taps (style 32); the terrarium's jackrabbit gathers its hind legs under
// its trunk in each bound (style 24); the paludarium's wagtail walks, setting its feet down in turn and
// nodding its head (style 20, the STEPPERS of the locomotion); its skinks and its water dragon swim at the
// surface as a newt does, legs laid back along the flanks and the tail beating (style 30).
// Concertina crawlers that reach out from the end of a branch for another before they turn back.
const BRANCH_SEARCH=new Set(['treeBoa']);
// Ants that carry a load between the field and their nest, drawn as a part of their body (JOINT.load).
const LOAD_CARRIERS=new Set(['leafcutter','harvesterAnt']);
const speciesStyles={blueDart:11,goldDart:11,bumblebeeDart:11,strawberryDart:11,amazonDart:11,fireSalamander:12,tigerSalamander:12,fireSkink:12,blueTongue:12,
  jerboa:14,kangarooRat:14,greenPython:15,treeBoa:15,cubanSnail:16,forestSnail:16,treeSnail:16,amberSnail:16,bandedSnail:16,orchidRay:17,glacierBloom:18,
  blueMorpho:19,owlButterfly:19,postman:19,birdwing:19,cometMoth:29,yellowWagtail:20,jackrabbit:24,waterSkink:30,crocSkink:30,waterDragon:30,desertMillipede:26,giantMillipede:26,bumbleMillipede:26,oliveMillipede:26,
  harvesterAnt:31,weaverAnt:31,scarab:32,demoiselle:33,scarletDarter:34,emperorDragonfly:34,peacock:35,
  riverKingfisher:36,greenHeron:38,egret:39,jungleNymph:40,regalJumping:41,
  dayGecko:44,crestedGecko:45,redEye:47,collaredLizard:48,zebraTail:48,tamarin:49};
// The millipedes of the terrarium, the vivarium and the rainforest (style 26), whose segmented bodies lie
// along the way they came, as the trailing serpent bodies do.
const MILLIPEDE=26;
// Hands and feet close around a vertical stem or trunk and relax again on a blade or branch.
const STEM_GRIPPERS=new Set(['glassFrog','reedFrog','milkFrog','marmoset','splendidLeaf']);
// Walkers that hold a liana with their feet drawn in round it, as the frogs hold a reed: the giant walking
// stick stood on a liana with its long legs splayed as on the ground, its feet out in the air on either side.
const TWIG_GRIPPERS=new Set(['twigInsect']);
// Chameleons clasp a branch in their feet like pincers, two toes on one side of it and three on the other:
// on a root, a branch or the vine bridge of the vivarium their legs come in under the body round the wood,
// instead of splayed out on either side of it with the feet in the air, as they stood there before.
const BRANCH_GRIPPERS=new Set(['pantherChameleon','carpetChameleon']);
// Fish that steer with their pectoral fins, the forktail rainbowfish and the lyretail killifish, which hangs
// on them between its dashes, and the stone loach, propped on them as it lies on the gravel: folded back
// along the flanks while the tail drives, spread as it slows, hovers, brakes or lies still, and the one on
// the inside of a turn spread further.
const PECTORAL_STEERERS=new Set(['rainbowfish','killifish','stoneLoach']);
// Ants (style 31) that touch antennae with another of their kind close ahead of them: the weaver ant.
const ANTENNATORS=new Set(['weaverAnt']);
// Heavy six-legged walkers that rock onto each tripod of feet as it takes their weight (radians at a full
// walk): an insect walks on three feet at a time, the fore and hind feet of one side with the middle foot of
// the other, so the weight rests by turns on a side with two feet and the heavy body leans over to it. The
// Goliath beetle walked with its body level and still over its stepping legs.
const TRIPOD_ROCK={ goliath:.075 };
// The beat at which the tripod with two feet on the right (+z) side is halfway through its stance (the stance
// is the first 62 % of a foot's cycle; the right fore foot's cycle starts at the beat).
const RIGHT_TRIPOD=.31*Math.PI*2;

// Long-tailed walkers whose tail trails along the way the hips went, in the terrarium and the vivarium (and
// in the rainforest the green iguana, along its branch): through a turn it lies towards the inside, and it
// comes back in line only as the animal walks on about a tail's length (or, turning on the spot, a little
// later than the body).
const TRAILING_TAILS={terrarium:true,vivarium:true,rainforest:['greenIguana']}, TRAILING_FORMS=new Set(['gecko','lizard','agama','iguana','salamander']);
// Crawling serpent bodies that lie along the way they came (TRAIL_BODIES): a bend travels from the middle
// back to the tail at the pace of travel. TRAIL_NODE is the distance in model units between the middle and
// the two points behind it whose curvature the tail carries (half a tail and a whole tail behind);
// TRAIL_MOST the tightest it bends, per model unit, which leaves room between its head and its tail.
const TRAIL_NODE=.62, TRAIL_STEP=.04, TRAIL_MOST=1.8;

// Night rim colour: a faint biofluorescence that lets every resident read in the dark.
const NIGHT_RIM={terrarium:'#9fd7a8',vivarium:'#8ff0c0',paludarium:'#86e3e6',alien:'#c49bff',rainforest:'#93f2ae'};

function animalMaterial(resources, habitat, quality, feet) {
  const night={value:0}, clock={value:0}, textured={value:1}, rim={value:new THREE.Color(NIGHT_RIM[habitat] ?? '#9fe3d0')};
  // 1 with vivid glow: a neon outline and glowing pale markings at night. 0 with realistic light.
  const neon={value:1};
  const material=resources.keep(new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,
    roughness:.74,metalness:.035}));
  material.userData.habitatFinish='animal';
  material.userData.habitatNeon=neon;
  material.defines = {HABITAT_VARIANT: 1, HABITAT_SOLES:feet.length/3, ...(habitat === 'alien' ? {ALIEN_PIGMENT: 1, ALIEN_CARRIAGE: 1} : {}),
    ...(MARK_LAYERS[quality] === 1 ? {HABITAT_SINGLE_MARK: 1} : {})};
  material.onBeforeCompile=(shader)=>{
    shader.uniforms.habitatFeet={value:feet};
    shader.uniforms.habitatGlow=night;
    shader.uniforms.habitatClock=clock;
    shader.uniforms.habitatNightRim=rim;
    shader.uniforms.habitatNeon=neon;
    shader.vertexShader=shader.vertexShader.replace('#include <common>', /* glsl */`
      #include <common>
      uniform float habitatClock;
      attribute vec4 habitatJoint;
      attribute vec2 habitatDetail;
      attribute vec4 habitatBeat;
      attribute vec4 habitatAction;
      uniform vec3 habitatFeet[HABITAT_SOLES];
      varying float animalGlowMask;
      varying float peacockWing;
      mat2 habitatTurn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
      // A walker's turn per step cycle and the share of its steps that carries it forward (the rest are
      // steps round a pivot), packed as a negative number in the fourth action channel; anything else
      // there means no turn and full steps.
      vec2 walkerSteps() {
        float packed=-habitatAction.w-1.;
        if(packed<0.) return vec2(0.,1.);
        packed=mod(packed,65536.);
        float share=floor(packed/2048.+.0001);
        return vec2((packed-share*2048.)/800.-1.2,share/31.);
      }
      // A body that lies along the way it came (TRAIL_BODIES): its curvature is k0 from the head to its
      // middle, then runs through k1 half a tail behind (h) and k2 a whole tail behind, and stays k2 beyond.
      // The direction of the body at s along it, against the direction of its middle.
      float trailAngle(float s,vec3 k,float h) {
        if(s>=0.) return k.x*s;
        float d=max(s,-h), angle=k.x*d-(k.y-k.x)*d*d/(2.*h);
        if(s<-h) {
          d=max(s+h,-h); angle+=k.y*d-(k.z-k.y)*d*d/(2.*h);
          angle+=k.z*min(0.,s+2.*h);
        }
        return angle;
      }
      // The point of the body's line at s along it, the line's length kept through the bend (Simpson's rule).
      vec2 trailPoint(float s,vec3 k,float h) {
        vec2 sum=vec2(1.,0.);
        for(int i=1;i<=8;i++) {
          float angle=trailAngle(s*float(i)/8.,k,h);
          sum+=(i==8 ? 1. : i==i/2*2 ? 2. : 4.)*vec2(cos(angle),sin(angle));
        }
        return sum*s/24.;
      }
      // A concertina crawler (style 15, the green python) moves in reaches and gathers instead of a gliding
      // wave. Its body lies in S-bends packed to CONCERTINA_PACK of its length, which hold it in place. Over
      // the first half of each cycle the bends behind the middle stay where they are, gripping, while the
      // fore half straightens and carries the head forward; over the second half the head stays where it
      // has reached and the fore half bunches up again, drawing the bent rear half after it. The root moves
      // on at a steady pace, so the shader moves the body against it: the gripping half stays put in the
      // world. The bends keep the body's length: the centreline turns by an angle that runs as a sine along
      // it (one whole wave over the fore half, so the head always lies straight on) and is summed step by
      // step. Lying on a branch (the second action channel), the bends hang down on either side of it.
      // Searching from the end of a branch (the third action channel, the emerald tree boa), the bends of the
      // rear half hold on while the fore half straightens out past the end and the head swings slowly from
      // side to side and a little up, feeling for another branch.
      const float CONCERTINA_SPLIT=-.2, CONCERTINA_NECK=1., CONCERTINA_PACK=.62;
      // The bend that packs the body to a share of its length (the inverse of the Bessel function J0 to
      // fourth order).
      float concertinaBend(float packed) { return sqrt(8.*max(0.,1.-sqrt(packed))); }
      vec3 concertina(vec3 q, bool normalOnly) {
        float wavelength=CONCERTINA_NECK-CONCERTINA_SPLIT, k=6.2831853/wavelength;
        float reach=wavelength*(1.-CONCERTINA_PACK);
        float cycle=fract(habitatBeat.x/(4.35*reach));
        float gather=smoothstep(.5,1.,cycle);
        float search=habitatAction.z;
        float extended=max(search,smoothstep(.08,.45,habitatBeat.y)*(cycle<.5 ? smoothstep(0.,.5,cycle) : 1.-gather));
        float rear=concertinaBend(CONCERTINA_PACK), fore=concertinaBend(mix(CONCERTINA_PACK,1.,extended));
        // The swing of the head, in radians, spread over the fore half; each boa keeps its own time.
        float sweep=search*.55*sin(habitatClock*.85+habitatBeat.x);
        float x=position.x, end=min(x,CONCERTINA_NECK);
        float angle=(end<CONCERTINA_SPLIT ? rear : fore)*sin(k*(end-CONCERTINA_NECK))+sweep*smoothstep(CONCERTINA_SPLIT,CONCERTINA_NECK,end);
        if(normalOnly) { q.xz=habitatTurn(angle)*q.xz; return q; }
        vec2 line=vec2(0.);
        float du=(end-CONCERTINA_SPLIT)/16.;
        for(int i=0;i<16;i++) {
          float u=CONCERTINA_SPLIT+(float(i)+.5)*du;
          float turn=(u<CONCERTINA_SPLIT ? rear : fore)*sin(k*(u-CONCERTINA_NECK))+sweep*smoothstep(CONCERTINA_SPLIT,CONCERTINA_NECK,u);
          line+=vec2(cos(turn),sin(turn))*du;
        }
        line+=max(0.,x-CONCERTINA_NECK)*vec2(cos(sweep),sin(sweep));
        // Held out over the gap, the head rises a little and dips again as it feels its way.
        q.y+=search*(.07+.03*sin(habitatClock*.6+habitatBeat.x*1.7))*smoothstep(CONCERTINA_SPLIT,CONCERTINA_NECK+.3,x);
        // The middle of the body falls behind the steady root while the rear grips and catches up with it
        // while the rear is drawn in.
        float middle=CONCERTINA_SPLIT+reach*(gather-cycle);
        float hang=habitatAction.y, side=line.y;
        return vec3(middle+line.x-q.z*sin(angle),q.y-(sqrt(side*side+.0025)-.05)*hang*.85,side*(1.-.6*hang)+q.z*cos(angle));
      }
      vec3 poseAnimal(vec3 p, vec3 origin, bool normalOnly) {
        float kind=habitatJoint.x;
        float beat=habitatBeat.x;
        float gait=habitatBeat.y;
        float phase=habitatDetail.x;
        // Waders use the last component for distance along the neck.
        if(kind==0. && (habitatAction.x==38. || habitatAction.x==39.)) origin.z=0.;
        vec3 q=p-origin;
        if(kind==10. && (habitatAction.x==11. || habitatAction.x==13. || habitatAction.x==44. || habitatAction.x==45.)) {
          if(normalOnly) return p;
          float amount=clamp(habitatAction.z,0.,1.);
          if(origin.x>0. && (habitatAction.x==11. || habitatAction.x==13.)) {
            q.x*=habitatAction.x==11. ? 19. : 17.;
            q.y-=q.x*(habitatAction.x==11. ? .15 : -.08);
          }
          return origin+q*amount;
        }
        if(habitatAction.x==47. && !normalOnly) {
          float tuck=clamp(habitatAction.z,0.,1.);
          q.y*=1.-.29*tuck;
          if(phase== -2.) q.z*=1.-.46*tuck;
          if(kind==1. || kind==7.) q.z*=1.-.48*tuck;
        }
        if(kind==0. && habitatAction.x==41.) {
          float turn=-habitatAction.w*smoothstep(.04,.22,position.x);
          q.xz=habitatTurn(turn)*q.xz;
        }
        // The fiddler carries its heavy claw clear of the mud, absorbing the
        // alternating lateral steps at its shoulder. The idle wave adds to this.
        if(kind==0. && habitatAction.x==1. && habitatJoint.w>.1) {
          q.xy=habitatTurn(min(gait,1.)*(.22+.075*cos(beat*2.)))*q.xy;
        }
        if(kind==0. && !normalOnly && habitatAction.x!=6. && habitatAction.x!=32.) {
          // Breathing: the ribcage widens and lifts a little, more visibly while the animal rests. A beetle with a
          // rigid shell (style 32) breathes through its spiracles: its back and wing cases keep their size.
          float torso=(1.-smoothstep(.16,.62,abs(position.x+.04)))*smoothstep(.10,.30,position.y);
          float rest=1.-clamp(habitatBeat.y*2.4,0.,1.);
          float breath=sin(habitatClock*(2.0+fract(phase*1.37)*1.6)+phase*5.)*(.010+.020*rest)*torso;
          q.z*=1.+breath;
          q.y+=breath*max(0.,position.y-.18)*.55;
        }
        if(kind==0. && habitatAction.x==20. && !normalOnly) {
          // Walking, the wagtail's head holds still while the body goes on under it through most of each
          // step, then is thrust forward to catch up.
          float stepLength=max(0.,-habitatBeat.z-1.), u=fract(habitatBeat.x/6.2831853);
          float nod=u<.6 ? .3-u : .6*smoothstep(0.,1.,(u-.6)/.4)-.3;
          q.x+=smoothstep(.22,.34,position.x)*nod*stepLength*smoothstep(.6,1.,habitatAction.z);
        }
        if(kind==0. && habitatAction.x==16.) {
          // A snail's shell rides on its foot: through a turn it keeps the way it faced a moment ago and swings
          // round after the foot, about its middle (the lag, in radians, in the second action channel). On a
          // snail only the head and the shell are fixed to the body, the head ahead of the shell.
          float shell=1.-smoothstep(.10,.18,position.x);
          vec2 base=vec2(-.12,0.)-origin.xz;
          float lag=-habitatAction.y*shell;
          q.xz=normalOnly ? habitatTurn(lag)*q.xz : habitatTurn(lag)*(q.xz-base)+base;
        }
        if(kind==1. || kind==7.) {
          // A linear stance cancels forward body travel at the sole. The foot
          // returns on a shorter lifted arc while the other feet bear the load.
          float cycle=fract((beat+phase)/6.2831853);
          float stance=.62, swing=clamp((cycle-stance)/(1.-stance),0.,1.);
          float stepX=cycle<stance ? stance*.5-cycle : stance*(smoothstep(0.,1.,swing)-.5);
          float lift=sin(3.14159265*swing);
          float reach=habitatBeat.z, hip=habitatJoint.z;
          // Through a turn a planted foot stays where it was put down: the body's turn since the foot
          // touched the ground is undone at the foot, and it swings back into place in the air.
          vec2 steps=walkerSteps();
          // Alternating diagonal pairs alone use the two touchdown anchors.
          float pair=cos(phase);
          int slot=int(floor((-habitatAction.w-1.)/65536.))-1;
          vec3 plant=vec3(0.);
          if(slot>=0 && abs(pair)>.9999) plant=habitatFeet[2*slot+(pair>0. ? 0 : 1)];
          float plantedTurn=steps.x*(cycle<stance ? cycle : stance*(1.-smoothstep(0.,1.,swing)))+plant.z;
          float weight=1.-smoothstep(.055,max(.09,hip),position.y);
          if (reach<0.) {
            float flight=fract(beat/6.2831853);
            float hind=step(habitatJoint.y,0.);
            float extension=sin(3.14159265*min(1.,flight*1.7));
            float brace=sin(3.14159265*clamp((flight-.42)/.58,0.,1.));
            if(habitatAction.x==14.) {
              // A bipedal hopper never reaches for the ground with its forefeet: they stay folded up
              // under the chin. The long hind feet swing forward to meet the ground before touchdown,
              // and fold under the body as it sinks into the landing and springs again.
              float meet=sin(3.14159265*clamp((flight-.58)/.42,0.,1.));
              q.xy=habitatTurn(hind*(.55*meet-.92*extension)+(1.-hind)*1.05)*q.xy;
              if(!normalOnly) {
                q*=1.-(1.-hind)*.38;
                if(kind==7.) q.x-=hind*.14*extension*weight;
              }
            } else {
              if(habitatAction.x==11.) {
                // A frog's hop runs on past the touchdown (the last fifth of the cycle): the hind legs trail
                // half stretched as it comes down, the forelegs reach for the ground and take the landing, then
                // both fold back under the body.
                float air=flight/.8, settle=clamp((flight-.8)/.2,0.,1.);
                extension=flight<.8 ? smoothstep(0.,.16,air)*(1.-.5*smoothstep(.3,.9,air)) : .5*(1.-smoothstep(0.,1.,settle));
                brace=flight<.8 ? smoothstep(.45,.95,air) : 1.-smoothstep(.15,1.,settle);
              }
              if(habitatAction.x==25.) {
                // A cricket jumps with its long hind legs alone: they snap straight at the push, stay stretched
                // out behind it through the flight and fold again as it comes down, while the fore and middle
                // legs reach forward to take the landing.
                hind=step(habitatJoint.y,-.25);
                extension=smoothstep(0.,.08,flight)*(1.-smoothstep(.55,.95,flight));
              }
              // Swimming (the second action channel), a frog kicks its hind legs out level behind it rather
              // than down against the ground, and floats between kicks with them a little spread; its
              // forelegs stay back along its sides instead of reaching for a landing.
              float wet=max(0.,habitatAction.y);
              // A hare's bound (style 24): once the push is spent, its long hind legs swing forward under
              // the trunk, past where the forefeet reach for the ground, gathered for the next push, and
              // come back under the hips as it lands.
              float gather=habitatAction.x==24. ? .85*sin(3.14159265*clamp((flight-.52)/.48,0.,1.)) : 0.;
              q.xy=habitatTurn((-hind*(.92*extension-gather)+(1.-hind)*.39*brace)*(1.-.7*wet))*q.xy;
              if(wet>0.) q.xz=habitatTurn(sign(habitatJoint.w)*wet*(hind*(.35+.75*extension)+(1.-hind)*.45))*q.xz;
              if(!normalOnly && kind==7.) q.x-=hind*.14*extension*weight;
            }
          } else if (!normalOnly) {
            // Only the share of the steps that carries the body forward moves the foot back along it.
            float contact=reach*steps.y*stepX*weight;
            float immersed=habitatAction.y;
            // A turtle hauling out onto a log (the third action channel, above zero) walks with its forelegs on
            // the wood while its hind legs still paddle.
            if(habitatAction.x==2.) immersed*=1.-clamp(habitatAction.z,0.,1.)*(1.-step(habitatJoint.y,0.));
            if(habitatAction.x==1.) q.z+=contact;
            else q.x+=contact*(1.-immersed);
            q.y+=reach*(habitatAction.x==23. ? .40 : .22)*lift*lift*weight*min(1.,gait*3.)*(1.-immersed);
            if(immersed>0.) {
              float side=sign(habitatJoint.w);
              if(habitatAction.x==3. || habitatAction.x==30.) {
                // A swimming newt does not row: it lays its legs back along its flanks, the feet drawn up
                // against the body, and swims with its tail. So does a lizard of the paludarium (style 30).
                // Braking at a stop (the third action channel, above zero) it swings them out and forward
                // against the water instead, the forelegs well forward of the shoulder, the hind legs out
                // to the side.
                float brake=clamp(habitatAction.z,0.,1.), fore=1.-step(habitatJoint.y,0.);
                q.y+=.2*weight*immersed*(1.-brake);
                q.xz=habitatTurn(side*immersed*mix(1.1,-.2-.75*fore,brake))*q.xz;
                q.z*=1.-.45*immersed*(1.-brake);
              } else {
                float paddle=habitatAction.x==5. ? immersed*(1.+min(0.,habitatAction.z)) : immersed;
                q.xz=habitatTurn(side*paddle*gait*.68*sin(beat+phase))*q.xz;
                q.y+=.04*weight*paddle*(1.+cos(beat+phase));
              }
            }
            // The turn is undone round the body's centre for the foot's resting place; the offset that
            // cancels the travel along the body is added back afterwards.
            vec2 travel=habitatAction.x==1. ? vec2(0.,contact) : vec2(contact*(1.-immersed),0.);
            vec2 around=q.xz+origin.xz-travel;
            q.xz=habitatTurn(plantedTurn*weight*(1.-immersed))*around-origin.xz+travel;
            q.xz+=plant.xy*weight*(1.-immersed);
          } else {
            q.y+=q.x*reach*steps.y*stepX/max(.10,hip)*sin(3.14159*weight);
            q.xz=habitatTurn(plantedTurn*weight)*q.xz;
          }
          // Over a gap the tamarin reaches with each hand in turn, then brings the feet across.
          // Keep the shoulder and hip anchored while the active hand or foot clears the bark.
          if(habitatAction.x==49. && habitatAction.z>0.) {
            float delay=.45*step(habitatJoint.y,0.)+.17*step(0.,habitatJoint.w);
            float reachPhase=clamp((habitatAction.z-delay)/.38,0.,1.);
            float stretch=sin(3.14159265*reachPhase);
            q.xy=habitatTurn(.35*stretch)*q.xy;
            if(!normalOnly) q.xy+=vec2(.085,.04)*stretch*weight;
          }
          // Up a reed a frog draws its hands and feet in under its belly, round the stem it holds, so its
          // toe pads lie on the stem instead of splaying out on either side of it as they do on the ground
          // (the third action channel, below zero, says how far; no winged animal sends it below zero).
          if(habitatAction.z<0.) q.zy=habitatTurn(-sign(habitatJoint.w)*.85*min(1.,-habitatAction.z))*q.zy;
          // A gliding leaf frog spreads the limbs from the shoulder and
          // hip, drawing the pads back towards the branch before contact.
          if(habitatAction.z>1.) {
            float open=habitatAction.z-1.;
            q.zy=habitatTurn(sign(habitatJoint.w)*.68*open)*q.zy;
            if(!normalOnly) q.z+=.13*sign(habitatJoint.w)*open*smoothstep(.04,.18,abs(position.z));
          }
        } else if(kind==2.) {
          // The wingtip lags the shoulder and cups on the recovery stroke.
          float outer=smoothstep(.16,.88,abs(position.z-habitatJoint.w));
          float power=habitatAction.w;
          // A bird braking onto a perch (a negative second action channel) beats wider, with the wings
          // swept forward.
          // A petal flier's second channel carries its turn instead (petal).
          // So does the comet moth's (style 29) the lag of its tails.
          bool petal=habitatAction.x==7. || habitatAction.x==17. || habitatAction.x==18. || habitatAction.x==29.;
          float flare=petal ? 0. : max(0.,-habitatAction.y);
          float stroke=phase*(.10+power*(1.+.35*flare)*(.90*sin(beat-outer*.52)-.13*outer*cos(beat)));
          q.xz=habitatTurn(-phase*.30*flare*outer)*q.xz;
          if(habitatAction.x==29.) {
            // The comet moth's long tails trail from its hind wings: through a turn they keep the way the body
            // pointed a moment ago and swing round after it, bending from where they leave the wing, the
            // more towards their tips (the lag, in radians, in the second action channel). At rest, as the
            // wings sweep back (the fold below), the tails bend back the other way and still trail behind it
            // instead of standing out to the sides.
            float tail=smoothstep(.3,1.3,-position.x);
            float bend=(-habitatAction.y-phase*1.14*habitatAction.z)*tail;
            float root=-.3-habitatJoint.y;
            if(normalOnly) q.xz=habitatTurn(bend)*q.xz;
            else q.xz=habitatTurn(bend)*vec2(q.x-root,0.)+vec2(root,q.z);
          }
          if(habitatAction.x==7. || habitatAction.x==18.) {
            // A flexible ray-like membrane carries an undulation to its trailing edge. In a turn the outer
            // wing (phase on the side away from the turn) beats wider and the inner one narrower.
            float wave=beat-1.6*outer+position.x*2.7;
            stroke=phase*(.13+.48*(1.+phase*habitatAction.y)*sin(wave));
            // The glacier bloomwing's pointed tips trail on the upstroke, bent down against it, and spring
            // straight on the downstroke.
            if(habitatAction.x==18.) stroke-=phase*.42*outer*outer*max(0.,cos(wave));
          }
          if(habitatAction.x==17.) {
            // A ray's fin: the root hardly lifts, and each beat runs out along the fin as a wave, half a
            // wavelength from the root to the margin, which rises and falls most and last; it runs a little
            // from the leading edge back as well. Measured over the whole fin, not saturating at mid-span,
            // where the outer half moved as one stiff board.
            float span=clamp((abs(position.z-habitatJoint.w)-.08)/1.1,0.,1.);
            stroke=phase*(.07+(.08+.38*span)*(1.+phase*habitatAction.y)*sin(beat-2.9*span+position.x*.9));
          }
          if(habitatAction.x==8.) {
            // Hummingbird sweep lies largely in the horizontal plane. The
            // membrane pitches at reversal while the trunk can hold position.
            q.xz=habitatTurn(phase*.84*sin(beat-.18*outer))*q.xz;
            q.xy=habitatTurn(.39*cos(beat))*q.xy;
            stroke*=.32;
          }
          float fold=habitatAction.z;
          if(habitatAction.x==33.) {
            // A damselfly brings both pairs together along the abdomen. A brief flick
            // releases the sweep while the feet remain on the seed head.
            q.zy=habitatTurn(mix(stroke,.16*phase,fold))*q.zy;
            q.xz=habitatTurn(phase*1.52*fold)*q.xz;
          } else if(habitatAction.x==34.) {
            // A true dragonfly rests with the four wings spread almost level.
            q.zy=habitatTurn(mix(stroke,-.09*phase,fold))*q.zy;
          } else if(habitatAction.x==19. || habitatAction.x==35.) {
            // A butterfly at rest (style 19) holds its wings closed upright over its back, the undersides
            // out, leaning a little back, instead of sweeping them back along its body as a bird does;
            // fanning them in the sun, it opens them partway.
            q.zy=habitatTurn(mix(stroke,1.42*phase,fold))*q.zy;
            q.xy=habitatTurn(.3*fold)*q.xy;
          } else {
            q.zy=habitatTurn(mix(stroke,.29*phase,fold))*q.zy;
            q.xz=habitatTurn(phase*1.14*fold)*q.xz;
            q.z*=1.-.41*fold;
          }
          // A hummingbird's stroke plane is tilted forward against its body by the angle at which it holds
          // the body up while hovering: hovering, the stroke is level; flying on with the body level, the
          // stroke tilts forward and drives it.
          if(habitatAction.x==8.) q.xy=habitatTurn(-${HOVER_TILT.toFixed(2)})*q.xy;
        } else if(kind==3.) {
          float distal=smoothstep(.01,.63,phase<=-1. ? -1.-phase : abs(position.x-habitatJoint.y));
          float trail=-habitatBeat.w*.23*distal+(habitatAction.x==13. ? 0. : .16*sin(beat-distal*1.7)*gait);
          // Braking, a bird spreads its tail, each half out to its own side, and presses it down.
          // A petal flier's second channel carries its turn instead (petal), the comet moth's its tails' lag.
          bool petal=habitatAction.x==7. || habitatAction.x==17. || habitatAction.x==18. || habitatAction.x==29.;
          float flare=petal ? 0. : max(0.,-habitatAction.y);
          q.xz=habitatTurn(distal*(trail-sign(position.z)*.42*flare))*q.xz;
          q.xy=habitatTurn(.32*flare*distal)*q.xy;
          // A bipedal hopper's long tail is its balance: held out and a little up while it hops, swung
          // higher as the body pitches into a landing, and let down to the ground when it sits.
          if(habitatAction.x==14.) q.xy=habitatTurn(mix(.30,-.10,gait)-.24*habitatAction.w)*q.xy;
        } else if(kind==4.) {
          float amplitude=(.045+.15*(1.-smoothstep(-1.1,.98,position.x)))*gait;
          float wave=beat+4.35*position.x;
          if(habitatAction.x==15.) q=concertina(q,normalOnly);
          else if(habitatAction.x==9.) {
            // Sidewinding lifts successive sections out of contact with the sand. The body lies nearly
            // broadside to its way, and in the contact phase the cross-body stroke cancels the travel
            // exactly (the wave advances 1/1.3 radian per unit of travel, and 1.3/4.35 is the width that
            // matches it), so a section on the sand stays where it was put down until it is lifted. The
            // width holds at any pace and fades only as the snake stops.
            float held=min(1.,gait*2.);
            float width=.30*held, rise=.09*held;
            if(normalOnly) q.x-=4.35*(-width*cos(wave)*q.z+rise*sin(wave)*q.y);
            else {
              q.z-=width*sin(wave);
              q.y+=rise*max(0.,.77-cos(wave));
            }
            // Through a turn a section on the sand stays put too: the body's turn since it touched down
            // is undone there, and it swings back into place while lifted. The fourth action channel
            // carries the path's curvature, from which the turn per radian of the wave follows.
            float perWave=-habitatAction.w*.427;
            float contact=fract((wave+.6944)/6.2831853), share=.2211;
            float swing=clamp((contact-share)/(1.-share),0.,1.);
            float planted=perWave*(contact<share ? contact*6.2831853 : 1.3889*(1.-smoothstep(0.,1.,swing)));
            q.xz=habitatTurn(planted)*q.xz;
          } else if(normalOnly) q.x-=amplitude*4.35*cos(wave)*q.z;
          else q.z+=amplitude*sin(wave);
          // Swimming at the surface a snake of the paludarium carries its head and neck up out of the water
          // (the second action channel, how far it is afloat), its body flat on the water behind them.
          if(!normalOnly && habitatAction.y>0.) q.y+=.12*habitatAction.y*smoothstep(.5,1.05,position.x);
          // Through a turn the whole body lies along the curve it travels, head and tail both towards the
          // inside, instead of swinging round its middle like a rigid stick. habitatAction.w carries the
          // curvature of the path for a serpent body. A sidewinder travels across its body, not along it,
          // so its body keeps its shape.
          // A concertina crawler bends along where its body now lies, not where it would lie at rest.
          float along=habitatAction.x==15. && !normalOnly ? q.x : position.x;
          float arc=habitatAction.x==9. ? 0. : habitatAction.w*along;
          // A body that lies along the way it came (TRAIL_BODIES) carries in its tail channel the curvature
          // of its path half a tail and a whole tail behind its middle: behind the middle the curvature runs
          // through those two, so a bend the head took travels back to the tail instead of the whole body
          // bending and straightening at once. Its line keeps its length through the bend.
          if(habitatBeat.w>999.5) {
            float code=habitatBeat.w-1000., first=floor((code+.5)/401.);
            vec3 k=vec3(habitatAction.w,(first-200.)*.01,(code-first*401.-200.)*.01);
            arc=trailAngle(along,k,${TRAIL_NODE.toFixed(2)});
            if(normalOnly) q.xz=habitatTurn(arc)*q.xz;
            else { vec2 line=trailPoint(along,k,${TRAIL_NODE.toFixed(2)}); q.x+=line.x-along-q.z*sin(arc); q.z=line.y+q.z*cos(arc); }
          } else if(normalOnly) q.xz=habitatTurn(arc)*q.xz;
          else { q.x-=q.z*sin(arc); q.z=q.z*cos(arc)+.5*arc*along; }
        } else if(kind==5.) {
          // A gliding snail (style 16) feels its way with its eye stalks only while it moves: they come to
          // rest when it stops and draw in a little, and stretch out again as it sets off.
          float feeling=habitatAction.x==16. ? gait : 1.;
          if(habitatAction.x==16. && !normalOnly) q*=.78+.22*gait;
          q.yz=habitatTurn(.16*feeling*sin(beat*.81+phase))*q.yz;
          // An ant (style 31) sweeps its antennae over the ground ahead as it walks, out to one side and the
          // other in turn, about where it is going next (the second action channel, which leads its turns).
          if(habitatAction.x==31.) q.xz=habitatTurn(-habitatAction.y-.3*min(1.,abs(gait))*sin(beat*.5+.6*phase))*q.xz;
        } else if(kind==6.) {
          // A fish that steers with its pectoral fins (PECTORAL_STEERERS) holds them folded back along its
          // flanks while its tail drives it and spreads them out as it slows, hovers or brakes, sculling them
          // to hold its place; in a turn the fin on the inside, the body's -z side turning left, spreads
          // further, a rudder and a brake. The third action channel says how far they spread, the fourth
          // (2 plus or minus 1) the turn. Other fins row with the beat.
          if(phase==0.) {
            // Raise both dorsal fans as the forktail brakes to face a rival.
            q.xy=habitatTurn(.72*(1.-habitatAction.z))*q.xy;
          } else if(habitatAction.x==4. && habitatAction.w>.5) {
            float inner=max(0.,-phase*(habitatAction.w-2.));
            float spread=clamp(habitatAction.z+.8*inner,0.,1.);
            q.xz=habitatTurn(phase*mix(.5,-.7,spread)+(.06+.22*spread)*sin(habitatClock*8.+phase*1.7))*q.xz;
          } else q.xz=habitatTurn(.39*sin(beat+phase))*q.xz;
        } else if(kind==8. && !normalOnly) {
          // Contraction travels along the soft foot under a rigid gastropod shell.
          float sole=1.-smoothstep(.06,.21,position.y);
          q.x+=.028*sole*sin(beat*2.+position.x*11.)*gait;
          q.y+=.009*sole*(1.+cos(beat*2.+position.x*11.))*gait;
        } else if(kind==9.) {
          if(habitatAction.x==20. && !normalOnly) {
            // A walking wagtail sets its feet down in turn, one step a beat (its length below -1 in the
            // stride channel): the planted foot stays where it was put while the body passes over it, and the
            // other swings forward, lifted, to come down as far ahead. Only on the ground, wings folded.
            float stepLength=max(0.,-habitatBeat.z-1.), u=fract(beat/6.2831853);
            float swinging=abs(mod(floor(beat/6.2831853),2.)-step(0.,habitatJoint.w));
            float foot=(1.-smoothstep(.02,habitatJoint.z,position.y))*smoothstep(.6,1.,habitatAction.z);
            q.x+=mix(.5-u,smoothstep(0.,1.,u)-.5,swinging)*stepLength*foot;
            q.y+=swinging*.35*stepLength*sin(3.14159265*u)*foot;
          }
          // Tucked back in flight; braking onto a perch, the feet swing forward to grasp the branch.
          q.xy=habitatTurn(mix(-1.03*(1.-habitatAction.z),.85,max(0.,-habitatAction.y)))*q.xy;
        }
        if(habitatAction.x==3. || habitatAction.x==4. || habitatAction.x==30.) {
          // A moving wave bends the posterior body and its attached tail and fins together.
          float rear=1.-smoothstep(-.78,.24,position.x);
          float wave=beat+position.x*5.;
          float bend=rear*habitatAction.y*gait;
          // A newt swims with its tail: the wave keeps going while it swims slowly, and widens along the
          // tail to its tip.
          // A paddle-tail newt gliding between pushes holds its tail straight: its sweep comes as a negative
          // gait, taken as it is, with no least wave, until the next push has it beating again.
          if(habitatAction.x==3. || habitatAction.x==30.) bend=rear*habitatAction.y*(gait<0. ? -gait : max(gait,.35))*(1.+1.6*clamp((-.45-position.x)/.7,0.,1.));
          if(normalOnly) q.x-=.60*bend*cos(wave)*q.z;
          else q.z+=.12*bend*sin(wave);
        }
        if(habitatAction.x==12.) {
          // A salamander or a skink walks with its trunk swinging from side to side in a standing wave that
          // turns the girdles against each other: the middle of the body bows out on the side of the foreleg
          // that is reaching forward, the head and the tail swing the other way. Each leg goes with its girdle.
          float along=kind==1. || kind==7. ? habitatJoint.y : position.x;
          float wave=3.14159265*clamp(along/.56,-1.25,1.25);
          float sway=.11*gait*cos(beat);
          if(normalOnly) q.xz=habitatTurn(-sway*3.14159265/.56*sin(wave))*q.xz;
          else q.z+=sway*cos(wave);
        }
        if(habitatAction.x==6.) {
          float pulse=.5+.5*cos(beat);
          if(!normalOnly) {
            vec3 center=vec3(0.,.43,0.);
            vec3 delta=position-center;
            q+=delta*vec3(.060,-.082,.060)*pulse;
          }
        }
        if(habitatAction.x==14.) {
          // A bipedal hopper sits and hops with its body raised in front, pivoting on the hips over its
          // hind legs; the tail keeps its own line. After each landing the body sinks between the hind
          // legs, whose feet stay on the ground, and rises again into the next spring (the fourth action
          // channel carries how far it has sunk).
          bool hindLeg=(kind==1. || kind==7.) && habitatJoint.y<0.;
          if(!hindLeg && kind!=3.) {
            if(normalOnly) q.xy=habitatTurn(.35)*q.xy;
            else {
              vec2 pivot=vec2(-.27,.25);
              q.xy=habitatTurn(.35)*(q.xy+origin.xy-pivot)+pivot-origin.xy;
            }
          }
          if(!normalOnly) q.y-=.08*habitatAction.w*(hindLeg ? smoothstep(.055,max(.09,habitatJoint.z),position.y) : 1.);
        }
        if(habitatAction.x==25. && !normalOnly) {
          // Crouching (the fourth action channel), a cricket's body sinks between its planted feet. Its hind
          // knees stay up where they were, so the thighs rise steeper over the body, loaded for the push.
          bool leg=kind==1. || kind==7.;
          float sink=.07*habitatAction.w, hip=habitatJoint.z;
          if(!leg) q.y-=sink;
          else if(habitatJoint.y<-.25) q.y-=kind==1. ? sink*(1.-smoothstep(hip,2.*hip,position.y)) : 0.;
          else q.y-=sink*smoothstep(.055,max(.09,hip),position.y);
        }
        if(habitatAction.x==26.) {
          // A millipede's segments follow the path its head traced, as a trailing serpent body does: in a
          // turn the body curves through it segment by segment instead of swinging round its middle like a
          // rod. The tail channel carries the curvature of the path at the middle, half a body behind and a
          // whole body behind (steps of .02 about 90); a leg goes with the segment it hangs from.
          float code=habitatBeat.w-1000.;
          if(code>-.5) {
            float lead=floor((code+.5)/32761.), rest=code-lead*32761., mid=floor((rest+.5)/181.);
            vec3 k=(vec3(lead,mid,rest-mid*181.)-90.)*.02;
            float along=kind==1. || kind==7. ? habitatJoint.y : position.x;
            float arc=trailAngle(along,k,${TRAIL_NODE.toFixed(2)});
            if(normalOnly) q.xz=habitatTurn(arc)*q.xz;
            else {
              vec3 bent=q+origin;
              bent.xz=trailPoint(along,k,${TRAIL_NODE.toFixed(2)})+habitatTurn(arc)*vec2(bent.x-along,bent.z);
              q=bent-origin;
            }
          }
        }
        if(habitatAction.x==5.) {
          float flip=max(0.,habitatAction.z);
          float pick=max(0.,-habitatAction.z);
          // Curl the abdomen progressively, carrying the fan with the last segment.
          float bend=flip*.46*smoothstep(.04,.55,-position.x);
          vec2 pivot=vec2(-.06,.22)-origin.xy;
          q.xy=normalOnly ? habitatTurn(bend)*q.xy : habitatTurn(bend)*(q.xy-pivot)+pivot;
          if(!normalOnly && (kind==1. || kind==7.) && habitatJoint.y>.10) {
            // Alternating front feet rake the substrate and bring a particle up to the mouth.
            float cycle=habitatClock*15.+phase;
            float tip=pick*(1.-smoothstep(.02,.19,position.y));
            float lift=.5+.5*sin(cycle);
            q.x+=tip*(.06*cos(cycle)+(.23-habitatJoint.y)*lift);
            q.y+=tip*.14*lift*lift;
            q.z-=tip*sign(habitatJoint.w)*.14*lift;
          }
        }
        // A leafcutter's leaf (JOINT.load, hinged at its mandibles) shows only while the ant carries it: the
        // third action channel, the wingless ant's fold, says how far, and the leaf grows out of its jaws or
        // shrinks back into them.
        if(habitatAction.x==48.) {
          // Forelimbs draw up under the breast while the tail balances the raised trunk.
          float rear=habitatAction.z;
          if((kind==1. || kind==7. || kind==8.) && habitatJoint.y>0.) q.xy=habitatTurn(-.88*rear)*q.xy;
          if(kind==3.) q.xy=habitatTurn(-.31*rear)*q.xy;
        }
        if(kind==10. && !normalOnly) q*=phase==8. ? habitatAction.y : habitatAction.x==37. ? 1. : habitatAction.x==36. ? 0. : clamp(habitatAction.z,0.,1.);
        if(habitatAction.x==16. && !normalOnly && (kind==5. || kind==8. || (kind==0. && phase==2.))) {
          // The head and feelers withdraw through the lip. The foot contracts
          // along the ground without moving the shell off its support.
          float pull=clamp(habitatAction.z,0.,1.);
          vec3 target=kind==8. ? vec3(-.12,.075,0.) : vec3(-.09,.24,0.);
          q=mix(q,target-origin,pull*(kind==8. ? .71 : .93));
        }
        return q+origin;
      }
      ${GESTURE_GLSL}
      #ifdef ALIEN_CARRIAGE
      ${ALIEN_CARRIAGE_GLSL}
      ${RESPONSE_GLSL}
      #endif
    `).replace('#include <beginnormal_vertex>', /* glsl */`
      #include <beginnormal_vertex>
      objectNormal=idleGesture(poseAnimal(objectNormal,vec3(0.),true),true);
      #ifdef ALIEN_CARRIAGE
      objectNormal=alienCarriage(respond(objectNormal,true),true);
      #endif
    `).replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      transformed=idleGesture(poseAnimal(transformed,habitatJoint.yzw,false),false);
      #ifdef ALIEN_CARRIAGE
      transformed=alienCarriage(respond(transformed,false),false);
      response=alienResponse();
      #endif
      animalGlowMask=habitatDetail.y*(.90+.10*sin(habitatBeat.x*.42+position.x*2.7));
      peacockWing=float(habitatAction.x==35. && habitatJoint.x==2.);
      if(habitatAction.x==10. || habitatAction.x==6.) animalGlowMask*=habitatAction.y;
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>', /* glsl */`
      #include <common>
      uniform float habitatGlow, habitatNeon;
      uniform vec3 habitatNightRim;
      #ifdef ALIEN_PIGMENT
      varying vec2 response;
      #endif
      varying float animalGlowMask;
      varying float peacockWing;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      #include <emissivemap_fragment>
      if(peacockWing>.5 && !gl_FrontFacing) diffuseColor.rgb=vec3(.025,.014,.009);
      float nightEdge=pow(1.-abs(dot(normal,normalize(vViewPosition))),2.4);
      vec3 coatLight=sqrt(max(diffuseColor.rgb,vec3(0.)));
      totalEmissiveRadiance+=habitatNightRim*habitatGlow*(.025+.2*nightEdge)*(.4+.6*coatLight)*(.4+.6*habitatNeon);
      // Vivid glow: a neon outline and glowing pale markings, like the reef fish at night.
      totalEmissiveRadiance+=habitatGlow*habitatNeon*(habitatNightRim*(.05+1.05*nightEdge)*(.55+.45*coatLight)
        +coatLight*smoothstep(.42,.86,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)))*.42);
      vec3 luminousPigment=mix(vec3(.25,.79,.64),sqrt(max(diffuseColor.rgb,vec3(0.))),.72);
      #ifdef ALIEN_PIGMENT
        // Photophores embedded in the tissue, with softer emission toward the limb.
        float grain=coatNoise(coatPoint.xy*18.+coatPoint.z*8.);
        float limb=abs(dot(normal,normalize(vViewPosition)));
        float tissueLight=(.62+.38*grain)*(.38+.62*sqrt(limb));
        ${PIGMENT_GLSL}
        totalEmissiveRadiance+=sqrt(max(diffuseColor.rgb,vec3(0.)))*animalGlowMask*habitatGlow*1.95*tissueLight;
      #else
        totalEmissiveRadiance+=luminousPigment*animalGlowMask*habitatGlow*2.3;
      #endif
    `);
    if(habitat==='alien') shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      if(response.x==15. && animalGlowMask<1.45) outgoingLight*=1.-.94*response.y;
      #include <opaque_fragment>
    `);
    shadeAnimalSurface(shader,textured);
  };
  return {material,night,clock,textured};
}

export function makeHabitatFauna({scene,resources,habitat,species=globalThis.LastraHabitatFauna?.SPECIES[habitat],
  stock,width,visibleWidth=(z)=>width*THREE.MathUtils.clamp((17.5-z)/17.5,.57,1.65),floorAt,random,
  quality='balanced',channelZ,waterLevel=.38,decorations=[],staticObstacles=[],smart,onContact,foodRandom,ecology}) {
  const total=Object.values(stock).reduce((sum,n)=>sum+(Number.isInteger(n) && n>0?n:0),0);
  // All sixteen WebGL attribute slots can be occupied. Share a uniform table
  // across batches, indexed by the spare high byte of the walker step code.
  const footOffsets=new Float32Array(6*Math.max(1,total));
  const {material,night,clock,textured}=animalMaterial(resources,habitat,quality,footOffsets);
  const trailing=TRAILING_TAILS[habitat], trailBody=TRAIL_BODIES[habitat];
  const actors=[],batches=[],pose=new THREE.Object3D();
  // Rocks and wood of the scenery and of the furniture the user adds become perches, ledges and branches.
  const supports=habitatSupports(staticObstacles,visibleWidth,floorAt);
  for(const path of furnitureSupports(decorations,visibleWidth,floorAt)) supports.push(path);
  const movement=habitatLocomotion({actors,random,width,visibleWidth,habitat,channelZ,waterLevel,floorAt,decorations,staticObstacles,onContact,foodRandom,supports,smart,ecology});
  // Stratify the initial population across the panorama; species still share the full territory.
  const territories=Array.from({length:total},(_,i)=>(i+.12+random()*.76)/total);
  for(let i=territories.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [territories[i],territories[j]]=[territories[j],territories[i]];
  }
  for(const [id,count] of Object.entries(stock)) {
    const info=species?.[id];
    if(!info || !Number.isInteger(count) || count<=0) continue;
    const n=Math.min(count,info.max), geometry=makeHabitatAnimalGeometry(resources,info,quality);
    const shape=bodyFootprint(geometry);
    const beats=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    const actions=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    actions.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatAction',actions);
    // Gesture of a resting animal: kind, amount and its own clock.
    const idle=new THREE.InstancedBufferAttribute(new Float32Array(n*4),4);
    idle.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatIdle',idle);
    beats.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('habitatBeat',beats);
    // On the alien planet the body's own motions over its feet and the lag of its tall parts (the carriage).
    const carriage=habitat==='alien' ? new THREE.InstancedBufferAttribute(new Float32Array(n*4),4) : null;
    if(carriage) { carriage.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute('habitatCarriage',carriage); }
    const mesh=new THREE.InstancedMesh(geometry,material,n);
    mesh.name=info.label;
    mesh.receiveShadow=true;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled=false;
    scene.add(mesh); batches.push({mesh,beats,actions,idle,carriage});
    for(let i=0;i<n;i++) {
      // Half start in front of the middle of the floor and half behind it, however deep the floor runs.
      const depth=random(), z=depth<.5 ? THREE.MathUtils.lerp(habitatBack(habitat)+1.7,-1.15,depth*2) : THREE.MathUtils.lerp(-1.15,6.0,depth*2-1);
      const x=(territories[actors.length]*2-1)*visibleWidth(z)*.89;
      const bank=random()<.51?1:-1, heading=random()*Math.PI*2, scale=info.size*(.90+.18*random());
      const style=speciesStyles[info.id] ?? animationStyles[info.form] ?? 0;
      movement.start({mesh,beats,actions,idle,footOffsets,footIndex:actors.length,carriages:carriage,style,index:i,info,movement:info.movement,x,z,bank,heading,scale},shape);
    }
  }
  // Each individual differs a little in tint and in where its markings fall.
  for(const a of actors) a.variant=Math.floor(random()*256)*256+Math.floor(random()*256);
  const effects=habitat==='alien' ? alienTraces(scene,resources,actors,quality,floorAt) : null;
  const receivers=actors.map(actor=>(actor.renderPosition=new THREE.Vector3()));
  const emitters=[];
  for(const a of actors) {
    const orb=a.info.form==='orb', firefly=a.info.form==='firefly';
    const scorpion=habitat==='terrarium' && a.info.form==='scorpion';
    // Use the same fluorescent vertex mask as the skin shader. Species without
    // luminous tissue never occupy a light slot.
    const geometry=a.mesh.geometry;
    if (geometry.userData.emission === undefined) {
      const detail=geometry.getAttribute('habitatDetail');
      let sum=0;
      for(let i=0;i<detail.count;i++) sum+=detail.getY(i);
      geometry.userData.emission=sum/detail.count;
    }
    const emission=geometry.userData.emission;
    if(!orb && !firefly && !scorpion && emission<.008) continue;
    a.lightPosition=new THREE.Vector3();
    a.lightSource={position:a.lightPosition,visible:()=>a.visible,pulse:1,
      color:new THREE.Color(firefly?'#e4ff88':scorpion?'#88d7b3':a.info.accent),
      power:orb?5.8:firefly?1.1:scorpion?.48:Math.min(3,emission*7*a.scale),
      radius:orb?5.4:firefly?2.45:scorpion?1.55:1.6+a.scale};
    a.flashPhase=a.x*.47+a.z*.83;
    emitters.push(a.lightSource);
  }
  const {lerp,clamp}=THREE.MathUtils;
  // A walker's turn per step cycle and the share of its steps that carries it forward, from the last
  // tick, eased so neither jumps under a planted foot. Steps round a pivot move the feet round the body
  // instead of back along it. Packed for the shader; the audit reads the same values back.
  function walkerSteps(a,delta) {
    // Upright on a stem the body turns about the stem's face by its roll: turning round up there, its
    // feet stay where they hold the stem as they do on the ground.
    const upright=a.web || a.onSupport && !a.bridge && a.support?.steep && STEM_GRIPPERS.has(a.info.id) ||
      a.stemClimb && !['turn','near','leaf','spin'].includes(a.stemClimb.stage);
    const stepped=a.beat-a.oldBeat, turned=upright ? -Math.atan2(Math.sin(a.roll-a.oldRoll),Math.cos(a.roll-a.oldRoll))
      : Math.atan2(Math.sin(a.heading-a.oldYaw),Math.cos(a.heading-a.oldYaw));
    // Up or down a stem the body travels upright: its climb is what carries it along, so the feet that
    // hold the stem stay where they gripped it instead of riding up with the body.
    const expected=Math.abs(stepped)/(Math.PI*2)*a.stride*a.scale, moved=upright ? Math.hypot(a.x-a.oldX,a.z-a.oldZ,a.base-a.oldBase)
      : Math.hypot(a.x-a.oldX,a.z-a.oldZ);
    const turnStep=Math.abs(stepped)>1e-4 ? clamp(Math.PI*2*turned/stepped,-1.2,1.2) : Math.abs(turned)<1e-5 ? 0 : (a.turnStep ?? 0);
    const share=expected>1e-5 ? clamp(moved/expected,0,1) : (a.stepShare ?? 1);
    const ease=1-Math.exp(-Math.max(0,delta)*10);
    a.turnStep=(a.turnStep ?? turnStep)+(turnStep-(a.turnStep ?? turnStep))*ease;
    a.stepShare=(a.stepShare ?? share)+(share-(a.stepShare ?? share))*ease;
    const turnLevel=Math.round((a.turnStep+1.2)*800), shareLevel=Math.round(a.stepShare*31);
    a.shownSteps=[turnLevel/800-1.2,shareLevel/31];
    return shareLevel*2048+turnLevel;
  }
  // A body that lies along the way it came (TRAIL_BODIES) records the curvature of its path against the
  // length it covers (reach, model units), in steps of TRAIL_STEP; the tail is shaped from that record,
  // half a tail and a whole tail behind. Packed for the shader, which tells it from the tail turn other
  // bodies carry by its size.
  function trailCode(a,reach,turn=a.turnRate) {
    const t=a.trail ??= {bins:new Float32Array(48),head:0,fill:0,sum:0};
    const k=clamp(-turn/Math.max(.12,a.velocity)*a.scale,-TRAIL_MOST,TRAIL_MOST), count=t.bins.length;
    let ds=reach;
    if(ds>=count*TRAIL_STEP) { t.bins.fill(k); t.fill=t.sum=0; ds=0; }
    while(ds>1e-9) {
      const take=Math.min(ds,TRAIL_STEP-t.fill);
      t.sum+=k*take; t.fill+=take; ds-=take;
      if(t.fill>=TRAIL_STEP-1e-9) { t.bins[t.head]=t.sum/TRAIL_STEP; t.head=(t.head+1)%count; t.fill=t.sum=0; }
    }
    // The mean curvature of the bins whose middles lie from `from` to `to` behind the body's middle.
    const mean=(from,to)=>{
      let total=0,n=0;
      for(let j=0;j<count;j++) {
        const u=t.fill+(j+.5)*TRAIL_STEP;
        if(u>to) break;
        if(u>=from) { total+=t.bins[(t.head-1-j+count)%count]; n++; }
      }
      return n ? total/n : k;
    };
    const level=(value)=>clamp(Math.round(value/.01),-200,200)+200;
    a.shownTrail=[mean(.5*TRAIL_NODE,1.5*TRAIL_NODE),mean(1.5*TRAIL_NODE,2*TRAIL_NODE)];
    return 1000+level(a.shownTrail[0])*401+level(a.shownTrail[1]);
  }
  const contact=makeContactShadows(scene,resources,actors.length), groundNormal=new THREE.Vector3(), carried=[0,0,0,0];
  const traces=makeHabitatTraces(scene,resources,{habitat,floorAt,quality,waterLevel:habitat==='paludarium' ? waterLevel : undefined});
  // The golden silk spiders' webs.
  const webs=movement.webs().length ? makeHabitatWebs(scene,resources) : null;
  const silk=habitat==='vivarium' ? makeSilkSleeves(scene,resources,actors)
    : habitat==='terrarium' ? burrowSilk(scene,resources,actors) : null;
  let rain=0;

  function update(time,delta,day,glow) {
    contact.setStrength(.2+.36*day);
    night.value=glow;
    clock.value=time%3600;
    const blend=movement.update(delta,day);
    // A convex quadratic spline reconstructs continuous velocity at any render rate.
    // It stays inside the last three accepted positions, including a complete stop.
    const w0=.5*(1-blend)**2,w2=.5*blend*blend,w1=1-w0-w2;
    for(const a of actors) {
      const x=w0*a.olderX+w1*a.oldX+w2*a.x,z=w0*a.olderZ+w1*a.oldZ+w2*a.z;
      const yaw=a.oldYaw+blend*Math.atan2(Math.sin(a.heading-a.oldYaw),Math.cos(a.heading-a.oldYaw));
      let pitch=lerp(a.oldPitch,a.pitch,blend);
      // A butterfly with broad, heavy wings (a.rock) pitches with each beat, nose up through the downstroke
      // and down through the upstroke, as far as its wings beat (none with them folded or held out).
      if(a.rock && a.flies) pitch-=a.rock*lerp(a.oldWingPower,a.wingPower,blend)*Math.sin(lerp(a.oldBeat,a.beat,blend));
      pose.position.set(x,w0*a.olderY+w1*a.oldY+w2*a.y,z);
      if(a.perchLean && a.onSupport) {
        // Rotate about the toes at (-.055, .02), keeping both feet on the limb.
        pitch-=a.perchLean;
        const offset=a.scale*(-.055*(1-Math.cos(pitch))+.02*Math.sin(pitch));
        pose.position.x+=offset*Math.cos(yaw);
        pose.position.z-=offset*Math.sin(yaw);
        pose.position.y+=a.scale*(.02*(1-Math.cos(pitch))+.055*Math.sin(pitch));
      }
      a.renderPosition.copy(pose.position);
      if(a.lightPosition) a.lightPosition.set(x,pose.position.y+.32*a.scale,z);
      let roll=lerp(a.oldRoll,a.roll,blend);
      if(a.lightStart!==undefined && time>=a.lightStart) {
        const age=time-a.lightStart;
        if(age>=1.15 || a.gesturePending || a.strikePending || a.drinking || a.buzz || a.carryFish) {
          a.lightStart=undefined;
        } else if(!a.onSupport && (a.swims || a.flies)) {
          // A brief bank without changing the course of a school or a flock.
          roll+=.085*Math.sin(Math.PI*age/1.15)**2*(a.index%2 ? -1 : 1);
        } else {
          if(!a.gesture && a.lightGesture) a.gesturePending={name:a.lightGesture,free:true};
          a.lightStart=undefined;
        }
      }
      // Rolling to the right (+z) side down is a positive roll.
      if(TRIPOD_ROCK[a.info.id] && !a.flies) roll+=TRIPOD_ROCK[a.info.id]*lerp(a.oldAmplitude,a.amplitude,blend)*Math.cos(lerp(a.oldBeat,a.beat,blend)-RIGHT_TRIPOD);
      pose.rotation.set(roll,yaw,pitch,'YXZ');
      if(a.facingOffset) pose.rotateY(a.facingOffset);
      // An animal that finally finds room grows into view instead of popping up.
      const appear=a.appear ?? 1;
      pose.scale.setScalar(a.visible?a.scale*(appear<1 ? appear*appear*(3-2*appear) : 1):0); pose.updateMatrix();
      // The contact shadow stays on the ground and fades as the animal climbs or flies.
      const shadowIndex=actors.indexOf(a), ground=floorAt(x,z), lift=Math.max(0,pose.position.y-ground);
      // The ground's slope under the animal, so the shadow lies along the curve of the back wall.
      groundNormal.set(floorAt(x-.12,z)-floorAt(x+.12,z),.24,floorAt(x,z-.12)-floorAt(x,z+.12)).normalize();
      if(a.visible) contact.set(shadowIndex,x,ground+.025,z,yaw+(a.facingOffset??0),a.halfX*.9*(1+lift*.18),a.halfZ*.8*(1+lift*.18),Math.exp(-lift*.75),
        groundNormal);
      else contact.hide(shadowIndex);
      a.mesh.setMatrixAt(a.index,pose.matrix);
      // The tail bends with a smoothed turn rate, so a turn that eases or stops never flicks it.
      a.shownBend=(a.shownBend ?? a.turnRate)+(a.turnRate-(a.shownBend ?? a.turnRate))*(1-Math.exp(-Math.max(0,delta)*7));
      let tailBend=clamp(a.shownBend,-1.7,1.7);
      if(trailing===true ? TRAILING_FORMS.has(a.info.form) : trailing?.includes(a.info.id)) {
        // The tail points where the body pointed a moment ago: it follows the body's heading at a rate of
        // the pace over the tail's length, never slower than 1.6 a second. The shader bends the tail by the
        // turn it carries, 0.23 radian a unit, from root to tip.
        const tailLength=.62*a.scale;
        a.tailYaw=(a.tailYaw ?? yaw)+Math.atan2(Math.sin(yaw-(a.tailYaw ?? yaw)),Math.cos(yaw-(a.tailYaw ?? yaw)))
          *(1-Math.exp(-Math.max(0,delta)*(1.6+1.2*Math.abs(a.velocity)/tailLength)));
        tailBend=clamp(Math.atan2(Math.sin(a.tailYaw-yaw),Math.cos(a.tailYaw-yaw)),-.9,.9)/.23;
      }
      // A cricket's legs take their jumping pose from where its beat is in the flight (style 25): on the
      // ground the beat is held at the start of a cycle, whatever moved it there, and in the air it runs from
      // the start the launch gave it rather than from the ground's value of the last tick.
      let shownBeat=lerp(a.oldBeat,a.beat,blend);
      if(a.style===25) shownBeat=a.jumpPhase>=1 ? Math.round(shownBeat/(2*Math.PI))*2*Math.PI : Math.max(shownBeat,Math.floor(a.beat/(2*Math.PI))*2*Math.PI);
      // A gliding paddle-tail newt's sweep goes as a negative gait (see the newt's tail wave): from the start
      // of the glide until the next push has it back up to the least wave the others keep, so it never jumps.
      a.tailFree=Boolean(a.gliding) || Boolean(a.tailFree) && a.amplitude<.35;
      a.beats.setXYZW(a.index,shownBeat,lerp(a.oldAmplitude,a.amplitude,blend)*(a.tailFree ? -1 : 1),
        a.hops ? -1-(a.stepLength ?? 0) : a.stride,tailBend);
      // Flying fireflies use the immersion channel for their abdominal flash.
      // Drive both the pigment and the light on nearby leaves from this pulse.
      // A turtle or a newt paddles only clear of the bottom; where its feet reach the bottom it walks.
      let actionLevel=a.paddle ?? a.immersion;
      // A lizard or a snake up on a stone or a branch, stepping up onto it or coming down off it, is out of the
      // water, whatever water lies under it: it walks there. Climbing out of the water it went on swimming up
      // on the branch, its legs laid back. It takes to the water and leaves it over a moment.
      if(a.surfaceSwimmer && !a.hops) {
        const out=a.onSupport || a.climbTarget?.stage===2 || (a.climbOffset ?? 0)>.05;
        a.shownWet=(a.shownWet ?? actionLevel)+((out ? 0 : actionLevel)-(a.shownWet ?? actionLevel))*(1-Math.exp(-Math.max(0,delta)*6));
        actionLevel=a.shownWet;
      }
      if(a.style===animationStyles.orb) {
        const contraction=.5+.5*Math.cos(lerp(a.oldBeat,a.beat,blend)-.55);
        actionLevel=a.lightSource.pulse=.63+.37*contraction;
      } else if(a.style===animationStyles.firefly) {
        const flash=Math.max(0,Math.cos(a.info.id==='canopyFirefly' ? time*2.5+.13*Math.sin(a.flashPhase)
          : a.info.id==='lanternFirefly' ? time*2.85+a.flashPhase*Math.exp(-time*.14)
          : time*(2.5+.23*Math.sin(a.flashPhase))+a.flashPhase));
        const pulse=a.info.id==='wetlandFirefly' && !a.onSupport ? (a.lantern ?? 0) : flash**5;
        actionLevel=a.lightSource.pulse=.035+.965*pulse;
      } else if((a.flies || a.rootLeap?.stage==='air' || a.rootLeap?.stage==='down') && a.info.group==='birds') {
        // A bird's wings and tail read how hard it brakes or pushes off, as a negative level; so do a ground
        // bird's as it flies up onto a stone and down again (the ROOT_HOPPERS of the locomotion).
        actionLevel=-lerp(a.oldFlare ?? 0,a.flare ?? 0,blend);
      } else if(a.style===15) {
        // A concertina crawler lets its bends hang on either side of a branch, settling into them as it
        // gets on and drawing them up as it gets off.
        a.shownHang=(a.shownHang ?? 0)+((a.onSupport || a.bridge ? 1 : 0)-(a.shownHang ?? 0))*(1-Math.exp(-Math.max(0,delta)*2.5));
        actionLevel=a.shownHang;
      } else if(a.style===29) {
        // The comet moth's long tails trail behind it: through a turn they keep the way it flew a moment ago
        // and swing round after it, about a third of a second behind. Their lag goes to the shader.
        const tailYaw=a.tailYaw ?? yaw;
        a.tailYaw=tailYaw+Math.atan2(Math.sin(yaw-tailYaw),Math.cos(yaw-tailYaw))*(1-Math.exp(-Math.max(0,delta)*3));
        actionLevel=clamp(Math.atan2(Math.sin(a.tailYaw-yaw),Math.cos(a.tailYaw-yaw)),-.7,.7);
      } else if(a.style===16) {
        // A snail's shell is heavy on its soft foot: through a turn it keeps the way it faced a moment ago
        // and swings round after the foot, about half a second behind. Its lag goes to the shader.
        const shellYaw=a.shellYaw ?? yaw;
        a.shellYaw=shellYaw+Math.atan2(Math.sin(yaw-shellYaw),Math.cos(yaw-shellYaw))*(1-Math.exp(-Math.max(0,delta)*1.8));
        actionLevel=clamp(Math.atan2(Math.sin(a.shellYaw-yaw),Math.cos(a.shellYaw-yaw)),-.4,.4);
      } else if(a.style===31) {
        // An ant's antennae go where it is going before its body does. Stopped, they swing towards the next
        // goal, which it only turns to at the end of its pause; under way, towards its course, faster than
        // the body can turn to it. The aim, against the way it faces, goes to the shader, which adds the
        // sweeps over the ground ahead.
        let toward=a.rest>0 && Number.isFinite(a.goalX) ? Math.atan2(a.z-a.goalZ,a.goalX-a.x) : a.hasCourse ? a.course : yaw;
        // With another of its kind close ahead, stopped or following it in file, a weaver ant reaches its
        // antennae out to the other instead (ANTENNATORS), as ants touch antennae where they meet on a trail.
        if(ANTENNATORS.has(a.info.id)) {
          let nearest=3*a.halfX;
          for(const b of actors) {
            if(b===a || !b.visible || b.info.id!==a.info.id || Math.abs(b.y-a.y)>.3) continue;
            const d=Math.hypot(b.x-a.x,b.z-a.z), bearing=Math.atan2(a.z-b.z,b.x-a.x);
            if(d<nearest && Math.abs(Math.atan2(Math.sin(bearing-yaw),Math.cos(bearing-yaw)))<1.3) { nearest=d; toward=bearing; }
          }
        }
        const aim=clamp(Math.atan2(Math.sin(toward-yaw),Math.cos(toward-yaw)),-.75,.75);
        a.feelerAim=(a.feelerAim ?? 0)+(aim-(a.feelerAim ?? 0))*(1-Math.exp(-Math.max(0,delta)*10));
        actionLevel=a.feelerAim;
      }
      // Resting animals bob, call, sit up, sway, preen or fan their wings; the gesture fades as soon as they move.
      const [gesture,amount,age]=stepGesture(a,time,delta,{night:1-day,rain});
      let fold=lerp(a.oldFold,a.fold,blend);
      if(a.info.id==='atlasMoth' && a.onSupport && day>.3) {
        fold*=1-THREE.MathUtils.smoothstep(day,.3,.65);
      } else if(a.info.id==='demoiselle' && a.onSupport) {
        const cycle=(movement.now()-a.landedAt)%2.35;
        const flick=THREE.MathUtils.smoothstep(cycle,1.05,1.17)*(1-THREE.MathUtils.smoothstep(cycle,1.24,1.48));
        fold*=1-.85*flick;
      } else if(a.info.id==='peacock' && a.onSupport) {
        // Warm in the sun, then close up. A touch exposes the eyespots in a single fast stroke.
        const since=movement.now()-a.landedAt;
        const bask=THREE.MathUtils.smoothstep(day,.42,.8)*THREE.MathUtils.smoothstep(since,.6,1)
          *(1-THREE.MathUtils.smoothstep(since,1.9,2.5));
        const touched=movement.now()-(a.touchedAt ?? -Infinity);
        const flash=THREE.MathUtils.smoothstep(touched,0,.12)*(1-THREE.MathUtils.smoothstep(touched,1.3,1.75));
        fold*=1-.96*Math.max(bask,flash);
      } else if(gesture===GESTURE_KINDS.fan && !(a.support?.feeding && (a.info.id==='owlButterfly' || a.info.id==='postman')))
        fold=fannedFold(fold,amount,age);
      // An alien petal flier beats its outer wing wider in a turn, on its second action channel, and some
      // close their petals part way as they brake (alienPetal).
      const petal=habitat==='alien' ? alienPetal(a,delta) : null;
      if(petal) { actionLevel=petal.petalTurn; fold=Math.max(fold,petal.petalFold); }
      if(a.info.id==='glacierBloom') fold=Math.max(fold,.66*(a.signal ?? 0));
      // An emerald tree boa lying at the end of its branch reaches out for another one (the BRANCH_SEARCH of
      // the locomotion): its wingless body's third action channel carries how far, and it draws its head back
      // before it turns.
      if(a.info.id==='tamarin') {
        fold=a.bridge ? a.bridge.done/a.bridge.distance : 0;
      } else if(a.info.id==='harlequinFrog' && a.buzz) {
        fold=a.buzz.u===1 ? -.22 : 1+.52*Math.sin(Math.PI*a.buzz.u);
      } else if(a.info.id==='splendidLeaf' && a.stemClimb?.spread) {
        fold=1+a.stemClimb.spread;
      } else if(a.info.id==='splendidLeaf' && a.bridge) {
        fold=1+Math.sin(Math.PI*a.bridge.done/a.bridge.distance);
      } else if(BRANCH_SEARCH.has(a.info.id)) {
        const searching=a.onSupport && !a.bridge && a.searching ? 1 : 0;
        a.shownSearch=(a.shownSearch ?? 0)+(searching-(a.shownSearch ?? 0))*(1-Math.exp(-Math.max(0,delta)*2));
        fold=a.shownSearch;
      } else if(STEM_GRIPPERS.has(a.info.id)) {
        // Upright on its reed the frog holds the stem with its hands and feet, easing them in as it comes
        // upright and out again as it gets off; sent below zero in the wingless frog's fold channel.
        // On a leaf (the locomotion's hold) they lie spread flat on the blade instead.
        const g=a.stemClimb;
        let held=g && !['turn','near'].includes(g.stage) ? g.hold ?? (g.stage==='on' ? g.u : g.stage==='off' ? 1-g.u : 1) : 0;
        if(a.onSupport && !a.bridge && a.support?.only==='marmoset') held=.62;
        if(a.onSupport && !a.bridge && a.support?.only==='milkFrog' && a.support.steep)
          held=1-THREE.MathUtils.smoothstep(a.supportT,.38,.62);
        a.shownGrip=(a.shownGrip ?? 0)+(clamp(held,0,1)-(a.shownGrip ?? 0))*(1-Math.exp(-Math.max(0,delta)*6));
        if(a.shownGrip>.002) fold=-a.shownGrip;
      } else if(TWIG_GRIPPERS.has(a.info.id)) {
        // On a liana a stick insect grips it with its tarsi, the legs drawn in under the body round it, easing
        // them in as it gets on and out as it gets off; on a buttress root or on the ground they spread.
        const held=a.onSupport && a.support?.piece==='liana' ? 1 : 0;
        a.shownGrip=(a.shownGrip ?? 0)+(held-(a.shownGrip ?? 0))*(1-Math.exp(-Math.max(0,delta)*4));
        if(a.shownGrip>.002) fold=-a.shownGrip;
      } else if(BRANCH_GRIPPERS.has(a.info.id)) {
        // On the wood, or stepping across from one piece of it to the next, a chameleon clasps it with its
        // feet, easing its legs in as it gets on and out as it steps down to the floor.
        const held=a.onSupport && a.support?.kind==='wood' || a.bridge ? 1 : 0;
        a.shownGrip=(a.shownGrip ?? 0)+(held-(a.shownGrip ?? 0))*(1-Math.exp(-Math.max(0,delta)*4));
        if(a.shownGrip>.002) fold=-a.shownGrip;
      } else if(a.style===animationStyles.newt && a.brake>.002) {
        // A paddle-tail newt braking at a stop swings its legs forward (the TAIL_GLIDERS of the locomotion),
        // sent above zero in the wingless newt's fold channel.
        fold=a.brake;
      } else if(a.style===animationStyles.turtle) {
        // Hauling out onto its basking log a turtle holds the wood with its forelegs while its hind legs still
        // paddle (logStep in the locomotion), sent above zero in the wingless turtle's fold channel.
        const grip=a.logClimb?.grip ?? 0;
        a.shownLogGrip=(a.shownLogGrip ?? 0)+(grip-(a.shownLogGrip ?? 0))*(1-Math.exp(-Math.max(0,delta)*8));
        if(a.shownLogGrip>.002) fold=a.shownLogGrip;
      }
      // A leafcutter carries its piece of leaf back to the nest and walks out again without it (the ant trail
      // of the locomotion); away from any nest it keeps it, on its way to one out of sight.
      if(LOAD_CARRIERS.has(a.info.id)) {
        a.shownLoad=(a.shownLoad ?? 1)+(((a.antLoad ?? true) ? 1 : 0)-(a.shownLoad ?? 1))*(1-Math.exp(-Math.max(0,delta)*4));
        fold=a.shownLoad;
      }
      a.idle.setXYZW(a.index,gesture,amount,age,a.carriages ? alienVariant(a) : a.variant ?? 0);
      // A serpent body has no wings: its fourth action channel carries the curvature of its path.
      let fourth=lerp(a.oldWingPower,a.wingPower,blend);
      if(a.info.id==='regalJumping') fourth=a.gaze ?? 0;
      if(a.info.id==='strawberryDart') fold=a.rider ?? 0;
      if(a.info.id==='redEye') fold=a.tuck ?? 0;
      if(a.style===16) fold=a.withdrawal ?? 0;
      if(a.info.id==='blueTongue') fold=gesture===GESTURE_KINDS.gape ? amount : 0;
      if(a.info.id==='whiptail') fold=clamp(a.velocity*3,0,1)*Math.pow(Math.max(0,Math.sin(time*7+a.phase)),5);
      if(a.info.id==='desertLocust') fold=Math.sin(Math.PI*(a.jumpPhase ?? 1));
      if(a.style===48) fold=a.rearing ?? 0;
      if(a.info.id==='kangarooRat' || a.info.id==='finch') {
        a.shownCargo=(a.shownCargo ?? 0)+((a.cargo?1:0)-(a.shownCargo ?? 0))*(1-Math.exp(-delta*6));
        if(a.info.id==='finch') actionLevel=a.shownCargo;
        else fold=.35+.65*a.shownCargo;
      }
      if(gesture===GESTURE_KINDS.strike && (a.info.id==='goldDart' || a.info.id==='pantherChameleon')) {
        fold=Math.sin(Math.PI*clamp(age/.43,0,1));
      }
      if(a.info.id==='dayGecko' || a.info.id==='crestedGecko')
        fold=Math.sin(Math.PI*clamp((movement.now()-(a.lickAt ?? -1))/.62,0,1));
      // A bipedal hopper sinks into each landing and rises into the next spring, over the wait between
      // two hops (the wait left at this frame, between the last two ticks).
      if(a.style===14) {
        const left=a.jumpPhase>=1 && a.jumpWait>0 ? clamp((a.jumpWait+(1-blend)/30)/Math.max(.05,a.jumpWaitFrom ?? a.jumpWait),0,1) : 0;
        fourth=left>0 ? Math.sin(Math.PI*left) : 0;
      }
      // A cricket (style 25) sinks into each landing and crouches over its hind legs before each jump, loading
      // them (the LOADER of the locomotion); the push leaves nothing of the crouch a tenth of the way into the
      // flight. The fourth action channel carries how far it has sunk.
      if(a.style===25) {
        const flight=(shownBeat/(2*Math.PI))%1;
        fourth=a.jumpPhase>=1 ? lerp(a.oldCrouch ?? 0,a.crouch ?? 0,blend) : (a.crouch ?? 0)*(1-THREE.MathUtils.smoothstep(flight,0,.1));
      }
      // How far a walker turns per step and how much of its stepping carries it forward: the shader keeps
      // its planted feet in place with them.
      if(!a.flies && !a.hops && a.info.movement!=='slither') {
        fourth=-1-walkerSteps(a,delta);
        a.shownYaw=yaw; a.shownBeat=shownBeat;
        plantFeet(a);
        if(a.soles) fourth-=(a.footIndex+1)*65536;
      }
      // A millipede (MILLIPEDE) lies along the way it came: its tail channel carries the curvature of its path
      // at its middle and half a body and a whole body behind, as a trailing serpent body's does, and all
      // three ease out while it rolls up at a touch, which coils a straight body. Its turn is read from the
      // way it faces, so that turning round at the end of a root, where it pivots without a turn rate, it
      // bends round too instead of swinging like a stick.
      if(a.style===MILLIPEDE) {
        const turned=Math.atan2(Math.sin(yaw-(a.trailYaw ?? yaw)),Math.cos(yaw-(a.trailYaw ?? yaw)));
        const rate=delta>0 ? clamp(turned/delta,-4,4) : 0;
        a.trailYaw=yaw;
        a.trailBend=(a.trailBend ?? 0)+(rate-(a.trailBend ?? 0))*(1-Math.exp(-Math.max(0,delta)*7));
        const reach=Math.max(Math.abs(a.velocity)/a.scale,Math.abs(a.trailBend)/TRAIL_MOST)*Math.max(0,delta);
        const curvature=clamp(-a.trailBend/Math.max(.12,a.velocity)*a.scale,-TRAIL_MOST,TRAIL_MOST);
        a.shownCurve=(a.shownCurve ?? 0)+(curvature-(a.shownCurve ?? 0))*(1-Math.exp(-reach/.1));
        if(a.visible) trailCode(a,reach,a.trailBend); else a.trail=null;
        const straight=gesture===GESTURE_KINDS.curl ? 1-amount : 1, [middle,end]=a.shownTrail ?? [0,0];
        const level=(value)=>clamp(Math.round(value*straight/.02),-90,90)+90;
        a.beats.setW(a.index,1000+(level(a.shownCurve)*181+level(middle))*181+level(end));
      }
      if(a.info.movement==='slither') {
        // Curvature of the path in model units, from the turn rate and the pace; turning on the spot,
        // the body coils as far as it can. The ends never bend more than about 80 degrees.
        // Coiled into a ball at a touch, the rosy boa bends its whole body as far as it goes.
        // A body that lies along its way (TRAIL_BODIES) keeps its length through a bend, so it takes the
        // path's own curvature and can bend further before its ends meet.
        const trails=Boolean(trailBody?.(a.info)), most=trails ? TRAIL_MOST : 1.2;
        const curvature=a.coilLeft>0 ? -1.6 : -(trails ? 1 : .7)*a.shownBend/Math.max(.12,a.velocity)*a.scale;
        // Its length along its way since the last frame, in model units: turning on the spot it coils along
        // a circle of its tightest bend, and covers the length of that circle the turn takes.
        const reach=trails ? Math.max(Math.abs(a.velocity)/a.scale,Math.abs(a.shownBend)/TRAIL_MOST)*Math.max(0,delta) : 0;
        // A body that lies along its way bends its fore part as it goes on, not where it lies still.
        const ease=trails && !(a.coilLeft>0) ? 1-Math.exp(-reach/.1) : 1-Math.exp(-Math.max(0,delta)*5);
        a.shownCurve=(a.shownCurve ?? 0)+(clamp(curvature,a.coilLeft>0 ? -1.6 : -most,most)-(a.shownCurve ?? 0))*ease;
        // Coiled up in ambush (the coil gesture) a viper's body follows the coil, not the curve of its path.
        fourth=a.shownCurve*(gesture===GESTURE_KINDS.coil ? 1-amount : 1);
        if(trails) {
          const code=a.visible && !a.sidewinding && a.style!==15 && !(a.coilLeft>0) ? trailCode(a,reach) : null;
          if(code===null) a.trail=null;
          else a.beats.setW(a.index,code);
        }
      }
      // A fish that steers with its pectoral fins (PECTORAL_STEERERS) spreads them as it falls below its pace,
      // into a hover, and further on the inside of a turn: the third action channel carries how far (0 to 1),
      // the fourth its turn, 2 plus or minus 1 (a walker's steps there are always below zero).
      if(PECTORAL_STEERERS.has(a.info.id) && a.style===animationStyles.fish) {
        const effort=Math.abs(a.velocity)/Math.max(.01,a.gait[0]*a.pace), ease=1-Math.exp(-Math.max(0,delta)*6);
        const spread=clamp((1.05-effort)/.75,0,1), turn=clamp(a.turnRate/1.6,-1,1);
        a.shownSpread=(a.shownSpread ?? spread)+(spread-(a.shownSpread ?? spread))*ease;
        a.shownTurn=(a.shownTurn ?? 0)+(turn-(a.shownTurn ?? 0))*ease;
        fold=a.shownSpread; fourth=2+a.shownTurn;
      }
      a.actions.setXYZW(a.index,a.sidewinding?9:a.carryFish?37:a.style,actionLevel,fold,fourth);
      if(a.carriages) a.carriages.setXYZW(a.index,...packCarriage(a,blend,carried));
      if(a.carriages) {
        const id=a.info.id;
        if(a.lightSource && id==='carbonOrb') a.lightSource.pulse*=1+1.4*(a.signal ?? 0);
        if(a.lightSource && id==='duskStrider') a.lightSource.pulse=a.signal ?? 0;
      }
    }
    for(const {mesh,beats,actions,idle,carriage} of batches) {
      mesh.instanceMatrix.needsUpdate=true; beats.needsUpdate=true; actions.needsUpdate=true; idle.needsUpdate=true;
      if(carriage) carriage.needsUpdate=true;
    }
    contact.commit();
    traces.update(actors,time);
    effects?.(movement.now());
    silk?.(movement.now());
    if(webs) {
      const hung=movement.webs();
      webs.set(hung.map(w=>w.site),movement.webVersion());
      webs.update(time,day,hung.map(w=>w.shake));
    }
  }
  // Showers send most animals to cover and bring the frogs out to call.
  function setWeather(level) {
    rain=clamp(level,0,1);
    movement.setWeather(rain);
  }
  update(0,0,1,0);
  // With surface textures off the animals keep their colours and identifying marks, without fine detail.
  function setTextures(enabled) { textured.value=enabled ? 1 : 0; }
  return {update,setWeather,meteor:movement.meteor,setTextures,setPixelScale:traces.setScale,actors,emitters,receivers,contactShadows:contact,food:movement.food,
    meshes:batches.map(batch=>batch.mesh),isAttracted:movement.isAttracted,attract:movement.attract,probe:movement.probe,stateOf:movement.stateOf};
}
