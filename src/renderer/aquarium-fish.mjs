import * as THREE from '../../node_modules/three/build/three.module.js';
import { makeFishMotion } from './aquarium-fish-motion.mjs';
import { makeRays } from './aquarium-ray.mjs';
import { placeMesh } from './aquarium-materials.mjs';
import { FAUNA_BATCH_LAYER, FAUNA_PART_LAYER, faunaBatches } from './aquarium-batches.mjs';

// The form and finish every species starts from; a species states only where it differs. Besides the
// body (shape: height, thickness, tail length, dorsal height, tail width) and its fins (tail, crest,
// pectoral, fins, sail, edge), each species declares:
const NEUTRAL = {
  // Fin archetypes: the tail (fork, round, lunate), the dorsal crest (arched, notched, split, long), the
  // pectorals (pointed, round), the long fins of some species (beak, streamer, fan, veil, filaments, or
  // plain), the height of a sail and how dark the fins' margin is.
  tail: 'fork', crest: 'arched', pectoral: 'pointed', fins: 'plain', sail: .59, edge: 0,
  // Head profile: how blunt the head is (0 tapers to the snout, 1 rounds off), how steep the forehead
  // rises (above 0) or how flat and low the head lies (below 0), and how wide it is against the body.
  head: 0, forehead: 0, headWidth: 1,
  // How sharply the belly narrows to a keel, as on a sardine.
  keel: 0,
  // Where the mouth opens and its form: terminal, superior (upturned), inferior (underslung, for
  // grubbing on the bed), beak (a narrow pointed snout) or tube (a long snout of even width); how far
  // the snout runs on, and how wide the mouth is.
  mouth: 'terminal', snout: 0, gape: 1,
  // Eye: radius and height on the head (a share of the body height); iris and pupil colours. Without an
  // iris colour the eye is a dark ring tinted with the pale colour.
  eye: .075, eyeHeight: .34, iris: null, pupil: '#030609',
  // The body wave: its amplitude (a share of the full swing, so the room a fish needs never grows) and
  // its wave number along the body. Fish that row with their pectorals or carry a stiff disc swing less.
  swim: [1, 5.7],
  // Scale size against the usual (0 for bare skin or bony plates), how glossy the skin is (0 matte to 1
  // glassy) and how silvery the flank, as the guanine of a sardine or a neon.
  scales: 1, gloss: .5, silver: 0,
  // Pairs of barbels at the mouth and their length against the usual.
  barbels: 0, barbelLength: 1,
  // Spines: caudal (a tang's blade at the base of the tail), opercle (on the gill cover), head (crests over
  // the eyes), dorsal (a spiny, serrated dorsal fin) and adipose (leading the adipose fin).
  spines: [],
  adipose: false,
  // Pelvic fins: their reach below the belly (long filaments from about 0.6) and how far back they sit:
  // under the pectorals for most reef fish, at mid-belly for carps, characins, catfish and herrings.
  pelvic: .16, pelvicAt: .3,
  // Extended rays: a long ray at the front of the dorsal, lyre filaments on the tail, the depth of a
  // forked tail, and trailing rays at the back of the soft dorsal and anal fins.
  dorsalRay: 0, lyre: 0, fork: 0, trailing: 0,
  // Pectoral fin size against the usual, and a second tail fin beside the first (a fantail goldfish).
  pectoralScale: 1, twin: false,
};
export const MOUTHS = ['terminal', 'superior', 'inferior', 'beak', 'tube'];
export const SPINES = ['caudal', 'opercle', 'head', 'dorsal', 'adipose'];
const ABDOMINAL = .02;

const FISH = {
  clown: { shape:[.45,.22,.42,.25,.37], palette:['#ef7925','#ffeac2','#1d1820'], size:.72, speed:1.32, pattern:0,
    head:.85, tail:'round', crest:'notched', pectoral:'round', edge:.95,
    iris:'#e8761f', swim:[.75,5.2], scales:.8, gape:.9, pelvic:.2 },
  tang: { shape:[.55,.16,.40,.17,.47], palette:['#2875dc','#f6d743','#142648'], size:1.08, speed:.82, pattern:1,
    head:.7, tail:'lunate', crest:'long', edge:.85, spines:['caudal'], snout:.05,
    mouth:'beak', gape:.7, eyeHeight:.42, swim:[.6,4.6], scales:.55, gloss:.45 },
  anthias: { shape:[.26,.11,.44,.19,.34], palette:['#df792a','#ffcb7f','#a6456b'], size:.49, speed:1.05, pattern:2,
    lyre:.62, dorsalRay:.42, iris:'#d25a3c', swim:[.9,5.7], pelvic:.24 },
  cardinal: { shape:[.35,.125,.42,.35,.40], palette:['#b2a48a','#e1dac2','#272234'], size:.59, speed:.79, pattern:3,
    crest:'split', fork:.3, trailing:.32, eye:.103, iris:'#3b3940', swim:[.7,5.2], scales:1.1, silver:.3, pelvic:.42 },
  sardine: { shape:[.20,.11,.4,.14,.30], palette:['#75958d','#deebe6','#213e46'], size:.58, speed:1.24, pattern:4,
    fork:.22, eye:.079, iris:'#c4ced0', keel:.55, swim:[.85,6.6], scales:.9, gloss:.7, silver:.8, pelvic:.12, pelvicAt:ABDOMINAL },
  rockfish: { shape:[.34,.175,.49,.33,.29], palette:['#a65c36','#de9d62','#312525'], size:1.07, speed:.64, pattern:5,
    pectoralScale:1.3, pectoral:'round', spines:['opercle','head','dorsal'],
    gape:1.6, headWidth:1.15, forehead:.12, iris:'#b27a3c', swim:[.8,5], gloss:.4, pelvic:.22 },
  tetra: { shape:[.22,.104,.35,.15,.27], palette:['#183e53','#5ce7ff','#d74753'], size:.50, speed:1.17, pattern:6,
    adipose:true, iris:'#9db8c6', swim:[.9,6.4], scales:.8, gloss:.65, silver:.35, pelvicAt:ABDOMINAL },
  discus: { shape:[.59,.145,.28,.42,.42], palette:['#ce5634','#e99f58','#4f292d'], size:1.11, speed:.66, pattern:7,
    head:.6, forehead:.22, gape:.55, iris:'#c8291f', swim:[.45,4.2], scales:.6, gloss:.55, pelvic:.3 },
  cory: { shape:[.30,.16,.40,.25,.29], palette:['#aa8f56','#ddd5aa','#364b42'], size:.57, speed:.62, pattern:8,
    head:.35, barbels:2, barbelLength:.9, adipose:true, spines:['adipose'], pectoral:'round',
    mouth:'inferior', forehead:.25, eyeHeight:.46, iris:'#a88b45', swim:[.7,5.5], scales:0, gloss:.6, silver:.45, pelvicAt:ABDOMINAL },
  blackClown: { shape:[.48,.215,.37,.38,.36], palette:['#251d21','#fff4da','#08070e'], size:.70, speed:1.22, pattern:0,
    head:.95, tail:'round', crest:'notched', pectoral:'round', edge:.6, pectoralScale:1.12, snout:-.04, dorsalRay:.12,
    iris:'#6b3a1c', swim:[.75,5.2], scales:.8, gape:.9, pelvic:.2 },
  yellowTang: { shape:[.61,.12,.32,.28,.40], palette:['#f7cd29','#fff197','#b6861a'], size:1.01, speed:.91, pattern:9,
    head:.55, tail:'lunate', crest:'long', spines:['caudal'], snout:.11,
    mouth:'beak', gape:.6, eyeHeight:.4, swim:[.6,4.6], scales:.5, gloss:.45 },
  regal: { shape:[.43,.14,.31,.39,.32], palette:['#daa236','#b8dded','#353b79'], size:1.08, speed:.83, pattern:10,
    spines:['opercle'], tail:'round', iris:'#2f3d7d', swim:[.6,4.8], pelvic:.26 },
  mandarin: { shape:[.26,.22,.35,.37,.35], palette:['#1b9a9c','#dfa636','#343b91'], size:.62, speed:.63, pattern:11,
    head:.5, crest:'split', pectoral:'round', pectoralScale:1.6, tail:'round', dorsalRay:.26,
    headWidth:1.3, forehead:-.3, gape:.7, eyeHeight:.38, iris:'#cf3326', swim:[.55,5], scales:0, gloss:.85, pelvic:.24 },
  // A yellow watchman goby: a long round body behind a big blunt head, the eyes set high on top, a wide
  // mouth, two dorsal fins and a rounded tail; it lies propped on its fins at the mouth of its burrow.
  goby: { shape:[.2,.16,.4,.3,.3], palette:['#e6bf35','#86d2f0','#8a6a24'], size:.6, speed:.6, pattern:23,
    head:.75, forehead:.18, headWidth:1.2, crest:'split', tail:'round', pectoral:'round', pectoralScale:1.15,
    eye:.098, eyeHeight:.56, iris:'#c99a2e', gape:1.35, swim:[.8,5.6], scales:.7, gloss:.55, pelvic:.18 },
  gramma: { shape:[.26,.128,.40,.27,.26], palette:['#aa379a','#f6be33','#3d195e'], size:.60, speed:.96, pattern:12,
    tail:'round', pelvic:.767, swim:[.85,5.9] },
  flame: { shape:[.41,.132,.33,.30,.31], palette:['#eb5b20','#f49b35','#302340'], size:.78, speed:.86, pattern:13,
    spines:['opercle'], dorsalRay:.16, swim:[.65,5], pelvic:.24 },
  butterfly: { shape:[.45,.106,.29,.34,.29], palette:['#efeee1','#dc8d41','#292432'], size:.91, speed:.81, pattern:14,
    fins:'beak', mouth:'beak', gape:.45, iris:'#1e1c22', swim:[.55,4.6], scales:.9, pelvic:.22 },
  moorish: { shape:[.43,.109,.31,.46,.35], palette:['#eceadc','#efcf59','#242631'], size:1.00, speed:.80, pattern:15,
    fins:'streamer', snout:.16, sail:.9, mouth:'tube', gape:.4, iris:'#202024', swim:[.55,4.6], scales:.5, pelvic:.2 },
  guppy: { shape:[.23,.11,.52,.30,.54], palette:['#437fba','#f9a247','#37316c'], size:.46, speed:.93, pattern:16,
    fins:'fan', mouth:'superior', gape:.7, iris:'#a7bfd0', swim:[1,6.2], pelvicAt:ABDOMINAL },
  betta: { shape:[.28,.13,.55,.35,.72], palette:['#4252c7','#d96093','#29306a'], size:.71, speed:.52, pattern:17,
    fins:'veil', mouth:'superior', iris:'#5a1d22', swim:[.85,5.2], scales:1.1, gloss:.65, silver:.35, pelvic:.34 },
  rummy: { shape:[.19,.099,.39,.17,.25], palette:['#9bbab0','#db4b4a','#39454b'], size:.48, speed:1.21, pattern:18,
    adipose:true, snout:.05, iris:'#b3302f', swim:[.9,6.6], scales:.8, gloss:.6, silver:.5, pelvicAt:ABDOMINAL },
  goldfish: { shape:[.41,.22,.52,.33,.6], palette:['#ea6a29','#ffd3a2','#ae3828'], size:.91, speed:.72, pattern:19,
    fins:'veil', head:.55, twin:true, iris:'#d99a3a', swim:[.8,5], scales:1.7, gloss:.7, silver:.45, pelvic:.22, pelvicAt:ABDOMINAL },
  angel: { shape:[.62,.101,.36,.55,.46], palette:['#d2d1bd','#f2e0a6','#1f2322'], size:.86, speed:.64, pattern:20,
    fins:'filaments', head:.25, sail:.8, lyre:.42, pelvic:1, iris:'#c4402a', swim:[.5,4.4], scales:.9, silver:.4 },
  koi: { shape:[.28,.19,.46,.215,.34], palette:['#eee1cd','#e95335','#5e5456'], size:1.27, speed:.71, pattern:21,
    head:.45, barbels:2, barbelLength:1.15, mouth:'inferior', headWidth:1.15, iris:'#a98a52', swim:[1,5], scales:1.8, gloss:.6,
    silver:.15, pelvicAt:ABDOMINAL },
};

// A species' full descriptor: its own values over the neutral ones.
export function fishForm(id) {
  const species = FISH[id];
  return species ? { ...NEUTRAL, ...species } : null;
}

// Paired fins (pectorals, and an angelfish's pelvic filaments) row on their own; other fins are part 2.
const PAIRED = 2.3;

// How finely a fish is built at each quality: rings along the body, vertices round each ring and rays in
// the dorsal and anal fins. Balanced is the look the fish were drawn at; the room a fish keeps in the water
// is always measured on the Eco body, so the quality never moves a fish.
export const FISH_DETAIL = Object.freeze({ eco: [21, 18, 9], balanced: [30, 26, 15], high: [40, 34, 19] });
const fishDetail = (quality) => FISH_DETAIL[quality === true ? 'balanced' : quality === false ? 'eco' : quality] ?? FISH_DETAIL.balanced;

function fishGeometry(species, quality) {
  const [height, thickness, tailLength, dorsal, tailWidth] = species.shape;
  const positions = [], pieces = [], finUv = [], indices = [], around = [], reach = [];
  // Each vertex keeps its part, its place across a fin (u, from the fin's front or top) and from the
  // fin's root (v, 0) to its margin (1), and, for the body's rings, how far round the body it lies.
  const register = (point, kind, u = 0, v = 0, round = NaN, fin = v) => {
    const index = positions.length/3;
    positions.push(...point);
    pieces.push(kind);
    finUv.push(u,v);
    around.push(round);
    reach.push(fin);
    return index;
  };
  const [ringCount, sideCount, finRays] = fishDetail(quality);
  const smooth = THREE.MathUtils.smoothstep;
  // The head rounds off for blunt-headed reef fish instead of tapering to a point.
  const envelopeAt = (t) => Math.pow(Math.max(.004, Math.sin(Math.PI*t)), t>.5 ? .72*(1-species.head*.55) : .72)*(.63+t*.47);
  const outline = (x, below) => {
    const t = THREE.MathUtils.clamp((x+.74)/1.68,0,1);
    return height*envelopeAt(t)*(below ? .88 : 1)+.065*(1-Math.min(t/.22,1));
  };
  const {mouth}=species;
  // An upturned mouth lifts the snout's tip and slopes the chin up to it; an underslung one drops the
  // tip under an overhanging snout.
  const lift = mouth==='superior' ? .3 : mouth==='inferior' ? -.2 : 0;
  let snoutTip = [0, 0];
  for (let ring=0; ring<=ringCount; ring++) {
    const t=ring/ringCount, x=-.74+1.68*t + (species.fins === 'beak' ? .19*t**7 : 0) + species.snout*t**9;
    const envelope = envelopeAt(t);
    const peduncle = .065 * (1 - Math.min(t/.22,1));
    const face = smooth(t,.8,1), crown = Math.sin(Math.PI*THREE.MathUtils.clamp((t-.55)/.4,0,1));
    const centre = .045*t + lift*height*face*face;
    // A beak narrows the snout to a point; a tube runs it on at an even width.
    const narrow = mouth==='beak' ? 1-.35*face : 1;
    const tube = mouth==='tube' ? smooth(t,.76,.92) : 0;
    const wide = 1+(species.headWidth-1)*smooth(t,.5,.75)*(1-.5*smooth(t,.9,1));
    for (let i=0; i<=sideCount; i++) {
      const a=i/sideCount*Math.PI*2, level=Math.cos(a), up=level>0;
      // A steep forehead rises over the eyes; a flat head lies low.
      const profile = up ? (1+species.forehead*crown)*(1-Math.max(0,lift)*face*.6) : .88*(1-Math.max(0,-lift)*face*.8);
      let radius = (height*envelope*profile+peduncle)*narrow;
      let across = (thickness*envelope+peduncle*.75)*narrow*wide*(up ? 1 : 1-species.keel*(-level)**1.2*(1-face));
      if (tube) { radius = THREE.MathUtils.lerp(radius,Math.min(radius,.052),tube); across = THREE.MathUtils.lerp(across,Math.min(across,.042),tube); }
      register([x, centre + level*radius, Math.sin(a)*across],0,0,0,Math.min(a,2*Math.PI-a)/Math.PI);
      if (ring && i) {
        const k=positions.length/3-1;
        indices.push(k-sideCount-2,k-sideCount-1,k-1,k-1,k-sideCount-1,k);
      }
    }
    if (ring===ringCount) snoutTip = [x, centre];
  }

  function membrane(origin, points, kind) {
    const center = register(origin,kind,.5,0);
    const ridge = points.map((point,j) => register(point.map((component, i) => component*.56+origin[i]*.44+Number(i===2)*.036),kind,j/(points.length-1),.56));
    const outer = points.map((point,j)=>register(point,kind,j/(points.length-1),1));
    for (let i=0; i<points.length-1; i++) indices.push(center,ridge[i],ridge[i+1],ridge[i],outer[i],outer[i+1],ridge[i],outer[i+1],ridge[i+1]);
  }

  const end = -.77-tailLength;
  if (species.fins === 'fan' || species.fins === 'veil') {
    const fringe = Array.from({ length: 25 }, (_, index) => {
      const angle = (index / 24 - .5) * Math.PI * 1.16;
      const fold = 1 + .09 * Math.cos(index * 2.3);
      return [-.77 - Math.cos(angle) * tailLength * fold, Math.sin(angle) * tailWidth * fold,
        Math.sin(index * .76) * .065 * Math.cos(angle)];
    });
    // A fantail goldfish has a double tail: two fans spread a little apart.
    if (species.twin) for (const side of [-1,1]) membrane([-.65,0,side*.03], [[-.73,-.07,side*.03],...fringe.map(([x,y,z])=>[x,y*.92,z+side*.11]),[-.73,.07,side*.03]], 1);
    else membrane([-.65,0,0], [[-.73,-.07,0],...fringe,[-.73,.07,0]], 1);
  } else if (species.tail === 'round') {
    const fan = Array.from({ length: 15 }, (_, index) => {
      const angle = (index / 14 - .5) * Math.PI * .92;
      return [-.77 - Math.cos(angle) * tailLength * .92, Math.sin(angle) * tailWidth, Math.sin(index * .9) * .012];
    });
    membrane([-.65,0,0], [[-.74,-.068,0],...fan,[-.74,.069,0]], 1);
  } else if (species.tail === 'lunate') {
    membrane([-.65,0,0], [[-.74,.069,0],[end+.05,tailWidth*.96,0],[end-.03,tailWidth*1.04,0],[end+tailLength*.2,tailWidth*.42,.012],
      [end+tailLength*.27,0,.016],[end+tailLength*.2,-tailWidth*.42,.012],[end-.03,-tailWidth*1.04,0],[end+.05,-tailWidth*.96,0],[-.74,-.068,0]],1);
  } else {
    // A lyretail's outer rays run on into long filaments.
    const {lyre}=species;
    membrane([-.65,0,0], [[-.74,.069,0],[end+.12,tailWidth*.85,0],[end-lyre,tailWidth*(1+lyre*.6),0],
      [end+.082,tailWidth*.49,.016],[end+tailLength*(.51+species.fork),0,.019],[end+.05,-tailWidth*.59,0],
      [end-lyre,-tailWidth*(.84+lyre*.6),0],[end+.13,-tailWidth*.72,0],[-.74,-.068,0]],1);
  }

  // A spiny dorsal is serrated: its spines stand clear of the membrane between them.
  const spiny = species.spines.includes('dorsal');
  const dorsalCount=spiny ? 18 : finRays;
  const upper=[], lower=[];
  for (let i=0;i<=dorsalCount;i++) {
    const t=i/dorsalCount, x=.61-t*1.28;
    const lobe=(from,to,power)=>Math.pow(Math.max(0,Math.sin(Math.PI*THREE.MathUtils.clamp((t-from)/(to-from),0,1))),power);
    // A clownfish's spiny and soft dorsal fins form two rounded lobes; a tang's runs long and low.
    const shape=species.crest === 'split' ? Math.max(lobe(0,.34,.55)*1.3,lobe(.44,1,.7)*.72)
      : species.crest === 'notched' ? Math.max(lobe(0,.46,.7)*.66,lobe(.36,1,.55))
      : species.crest === 'long' ? Math.pow(Math.max(0,Math.sin(Math.PI*t)),.3)*(1-.2*t)
      : Math.pow(Math.max(0,Math.sin(Math.PI*t)),.75)*(1-.41*t);
    const serration=spiny ? (i%2 ? .72 : 1.18) : (i%2 ? .93 : 1);
    const angel = species.fins === 'filaments';
    // An angelfish's dorsal and anal fins are broad sails swept back towards the tail.
    // Rising steadily from the head to a high point behind the middle, then falling away to the tail.
    const triangle = (peak, end) => t<peak ? THREE.MathUtils.smoothstep(t,.03,peak) : 1-THREE.MathUtils.smoothstep(t,peak,end);
    const sail = species.fins === 'streamer' ? Math.exp(-((t - .36)**2) / .031) * (species.sail ?? .59)
      : angel ? triangle(.5,.86) * (species.sail ?? .59) : 0;
    const keel = angel ? triangle(.56,.9) * (species.sail ?? .59) * .95 : 0;
    // A tang's dorsal and anal fins run long and low, close along the back and belly.
    const rise = species.crest === 'long' ? .045*THREE.MathUtils.clamp((x+.74)/1.68,0,1)+outline(x,false)*.94+(height*.16+dorsal)*shape
      : height*(.36+shape*.65)+dorsal*shape*serration;
    const drop = species.crest === 'long' ? outline(x-.21,true)*.94-.045*THREE.MathUtils.clamp((x-.21+.74)/1.68,0,1)-.17+(height*.14+dorsal*.8)*shape
      : shape*(height*.49+dorsal*.34);
    // Trailing rays run on from the back of the soft dorsal and anal fins into points swept to the tail.
    const trail = species.trailing*Math.exp(-(((t-.84)/.075)**2));
    upper.push([x - sail * (angel ? .95 : .42) - trail*.55,rise+sail+trail*.5,.013*Math.sin(t*8)]);
    lower.push([x-.21-keel*.9-trail*.5,-.17-drop-(species.fins === 'veil' ? shape*.29 : 0)-keel-trail*.42,.012*Math.cos(t*7)]);
  }
  if (species.dorsalRay) {
    const [x,y]=upper[Math.round(dorsalCount*.12)];
    membrane([x,y-.04,0],[[x+.025,y-.02,0],[x-.03,y+species.dorsalRay,.01],[x-.05,y-.01,0]],2);
  }
  membrane([.18,height*.48,0],upper,2);
  membrane([-.16,-height*.51,0],lower,2);
  // How far out from the middle the body's surface lies at a point on its side.
  const surface = (x, y) => {
    const t = THREE.MathUtils.clamp((x+.74)/1.68,0,1), envelope=envelopeAt(t);
    const level = y/(height*envelope*(y<0 ? .88 : 1));
    return thickness*envelope*Math.sqrt(Math.max(.08,1-level*level));
  };
  const [tipX, tipY] = snoutTip;
  for (const side of [-1,1]) {
    const base=thickness*.85*side, pec=species.pectoralScale;
    const fin=(points)=>points.map(([x,y,z])=>[.40+(x-.40)*pec,-height*.33+(y+height*.33)*pec,base+(z-base)*pec]);
    if (species.pectoral === 'round') membrane([.37,-height*.33,base], fin([[.40,-height*.27,base],[.2,-height*.27,base*1.42],
      [.03,-height*.45,base*1.88],[-.03,-height*.7,base*2.05],[.06,-height*.9,base*1.98],[.24,-height*.86,base*1.6],[.40,-height*.5,base]]),PAIRED);
    else membrane([.37,-height*.33,base], fin([[.40,-height*.27,base],[.16,-height*.34,base*1.47],[-.05,-height*.86,base*2.03],
      [.07,-height*1.01,base*1.97],[.29,-height*.66,base*1.38],[.40,-height*.48,base]]),PAIRED);
    // Pelvic fins hang from the belly, under the pectorals or further back; long ones (an angelfish's,
    // a gramma's) trail as filaments, short ones sweep back less.
    if (species.pelvic > 0) {
      const reach=species.pelvic, dx=species.pelvicAt-.3, span=Math.min(1,.4+reach);
      const px=(x)=>.44+dx-(.44-x)*span, root=side*Math.max(.015,surface(.38+dx,-.52*height)*.92);
      membrane([.43+dx,-.5*height,root], [[.44+dx,-.548*height,root],[px(.40),-.5*height-.33*reach,root*1.05],
        [px(.13),-.5*height-.83*reach,root*1.18],[px(.15),-.5*height-.45*reach,root*1.1],[px(.30),-.629*height,root]], PAIRED);
    }
    // Barbels droop from the corners of the mouth, the outer pair longer.
    for (let j=0; j<species.barbels; j++) {
      const length=(.09+.035*j)*species.barbelLength;
      const from=[tipX-.035-.05*j, tipY-.012-height*.05*j, side*(.024+.022*j)];
      const bend=[from[0]+length*.55, from[1]-length*.25, from[2]+side*length*.18];
      appendSpike(from, bend, .011, 0);
      appendSpike(bend, [bend[0]+length*.38, bend[1]-length*.36, bend[2]+side*length*.16], .007, 0);
    }
    if (species.spines.includes('opercle')) appendBall(.44, -height*.12, side*thickness*.74, .075, .014, .016, 2);
    if (species.spines.includes('caudal')) appendBall(-.64, .02, side*thickness*.34, .06, .013, .012, 5);
    // Cornea, iris and pupil use the same draw call and follow the body deformation. An eye set high
    // on the head sits on the narrower crown.
    const eyeRadius = species.eye, eyeY = height*species.eyeHeight;
    const bulge = (y) => Math.sqrt(Math.max(.1,1-(y/(height*envelopeAt(.833)))**2));
    const centerZ = thickness*.64*side*bulge(eyeY)/bulge(height*.34);
    appendBall(.66, eyeY, centerZ, eyeRadius * 1.15, eyeRadius*1.18, eyeRadius*.56, 3);
    appendBall(.677, eyeY+height*.01, centerZ+side*eyeRadius*.42, eyeRadius*.70, eyeRadius*.73, eyeRadius*.35, 4);
    appendBall(.700, eyeY+height*.05, centerZ+side*eyeRadius*.67, eyeRadius*.22, eyeRadius*.23, eyeRadius*.10, 5);
  }
  if (species.adipose) appendBall(-.43, height*.66, 0, .05, .04, .012, 2);
  // A corydoras's adipose fin is led by a stiff spine, raked back from its front edge.
  if (species.spines.includes('adipose')) appendSpike([-.37, height*.6, 0], [-.43, height*.66+.075, 0], .011, 2);
  if (species.spines.includes('head')) for (let j=0;j<5;j++) {
    const x=.66-j*.07, y=height*(.58+.12*Math.sin(j*.9));
    for (const side of [-1,1]) appendBall(x, y+.05, side*thickness*(.28+.05*j), .026, .085, .02, 2);
  }
  function appendBall(x,y,z,sx,sy,sz,kind) {
    const shape=new THREE.SphereGeometry(1,10,6);
    const attr=shape.attributes.position, start=pieces.length;
    for (let i=0; i<attr.count; i++) register([x+attr.getX(i)*sx,y+attr.getY(i)*sy,z+attr.getZ(i)*sz],kind);
    for (const i of shape.index.array) indices.push(start+i);
    shape.dispose();
  }
  // A thin cone from a base to a tip, for a fin spine.
  function appendSpike(base,tip,radius,kind) {
    const from=new THREE.Vector3(...base), axis=new THREE.Vector3(...tip).sub(from), length=axis.length();
    const shape=new THREE.ConeGeometry(radius,length,5,1).translate(0,length/2,0)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),axis.normalize()));
    const attr=shape.attributes.position, start=pieces.length, point=new THREE.Vector3();
    for (let i=0; i<attr.count; i++) {
      point.fromBufferAttribute(attr,i);
      register([from.x+point.x,from.y+point.y,from.z+point.z],kind,0,0,NaN,THREE.MathUtils.clamp(point.dot(axis)/length,0,1));
    }
    for (const i of shape.index.array) indices.push(start+i);
    shape.dispose();
  }
  // Anatomical coordinates, as on the land animals: along the body (0 at the snout's tip, 1 at the tail's
  // tip; filaments beyond it stay at 1), round it (0 on the back's midline, 0.5 on the middle of the flank,
  // 1 on the belly's) and, on a fin, a spine or a barbel, out from its root (0) to its margin or tip (1).
  // Fins, eyes and spines take the place round the body of the body's surface beside them: a dorsal fin
  // lies on the back, an anal fin on the belly, a tail's upper lobe above its lower one.
  const tailTip = -.77-tailLength, span = tipX-tailTip;
  const anatomy = new Float32Array(positions.length);
  for (let i=0; i<pieces.length; i++) {
    const x=positions[i*3], y=positions[i*3+1];
    let round=around[i];
    if (Number.isNaN(round)) {
      const t=THREE.MathUtils.clamp((x+.74)/1.68,0,1), centre=.045*t, rise=y-centre;
      const depth=height*envelopeAt(t)*(rise<0 ? .88 : 1)+.065*(1-Math.min(t/.22,1));
      round=Math.acos(THREE.MathUtils.clamp(rise/depth,-1,1))/Math.PI;
    }
    anatomy[i*3]=THREE.MathUtils.clamp((tipX-x)/span,0,1);
    anatomy[i*3+1]=round;
    anatomy[i*3+2]=reach[i];
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('fishPart',new THREE.Float32BufferAttribute(pieces,1));
  geometry.setAttribute('finUv',new THREE.Float32BufferAttribute(finUv,2));
  geometry.setAttribute('fishAnatomy',new THREE.BufferAttribute(anatomy,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .25;
  // Where the mouth opens, for the painted lips and the dropping jaw; and the body's length from the
  // snout's tip to the tail's, which the anatomical coordinate along the body spans.
  geometry.userData.snoutTip = snoutTip;
  geometry.userData.span = [tipX, span];
  return geometry;
}

// The painted mouth: the line of the lips from the snout's tip, its slant (radians below the horizontal,
// going back from the tip) and its length before the gape is applied.
const LIPS = { terminal:[.22,.075], superior:[.95,.08], inferior:[.42,.07], beak:[.12,.05], tube:[.05,.03] };

const pigmentShader = /* glsl */`
  varying vec3 fishBody;
  varying float fishRegion;
  uniform vec3 baseColor;
  uniform vec3 paleColor;
  uniform vec3 darkColor;
  uniform vec3 irisColor;
  uniform vec3 pupilColor;
  uniform vec4 fishSkin;
  uniform vec4 fishMouth;
  uniform vec2 fishSpan;
  uniform vec2 bodySize;
  uniform float tankTime;
  uniform float tankLight;
  // The textures switch: with textures off a fish keeps its proportions, colours and identifying marks,
  // and loses the fine detail (scales, the fin rays, fine sheen and secondary patterns).
  uniform float tankTextured;
  varying vec3 fishSeed;
  uniform float tankNight;
  varying vec2 finCoord;
  float stripe(float x, float center, float size) {
    return 1. - smoothstep(size*.83, size, abs(x-center));
  }
  // The markings are laid on the anatomical coordinates, which are fixed to the vertices and so bend with
  // the swimming body. x is the place along the body (0 at the snout, 1 at the tail's tip), read back in
  // the length the markings were drawn for; on the body y is the height on the flank as a share of the
  // body's local depth, scaled to its depth at mid-body, so a stripe along the middle of the flank follows
  // the body as it narrows to the head and the tail. Fins keep their height and use their own coordinates:
  // rays from the root to the margin across them, margins at their outer edge.
  float flankHeight(float around) {
    float level=cos(around*3.14159);
    return .02+level*(level>0. ? 1. : .88)*bodySize.x*.826;
  }
  vec3 paintFish(vec3 body,vec3 anatomy,float region) {
    float x=fishSpan.x-anatomy.x*fishSpan.y;
    float y=region<.5 ? flankHeight(anatomy.y) : body.y;
    float z=body.z;
    float belly=1.-smoothstep(-.39,.23,y);
    // Scales of the species' own size; bare skin and bony plates have none.
    float scaleSize=max(fishSkin.x,.01);
    float scaleX=(x+y*.17)*49./scaleSize;
    float scaleY=y*59./scaleSize;
    float stagger=mod(floor(scaleX),2.)*.5;
    float sheet=1.-smoothstep(.25,1.2,max(fwidth(scaleX),fwidth(scaleY)));
    float pattern=pow(max(0.,sin(scaleX*3.14159)*sin((scaleY+stagger)*3.14159)),3.)*sheet*step(.005,fishSkin.x)*tankTextured;
    float skin=1. + .15*pattern + .04*sin(x*38.+sin(y*18.)*2.)*tankTextured;
    vec3 pigment=mix(baseColor,paleColor,.23*belly);
    #if FISH_PATTERN == 0
      float marks = x + y*.19 + cos(y*10.+x*4.)*.04;
      float outline=max(stripe(marks,.46,.131),max(stripe(marks,-.03,.147),stripe(marks,-.61,.11)));
      float bar=max(stripe(marks,.46,.102),max(stripe(marks,-.03,.114),stripe(marks,-.61,.082)));
      pigment=mix(pigment,darkColor,outline);
      pigment=mix(pigment,paleColor,bar);
    #elif FISH_PATTERN == 1
      float saddle=(1.-smoothstep(.19,.24,abs(y-.13-sin(x*4.)*.13)))*(1.-smoothstep(.44,.62,x));
      pigment=mix(baseColor,darkColor,max(saddle*.93,smoothstep(.21,.45,y)*.72));
      pigment=mix(pigment,paleColor,1.-smoothstep(-.71,-.63,x));
    #elif FISH_PATTERN == 2
      pigment=mix(baseColor,mix(paleColor,darkColor,smoothstep(-.05,.28,y)),.39 + .30*sin(x*2.3-y*3.));
      // The violet stripe from the eye to the pectoral fin.
      pigment=mix(pigment,vec3(.62,.30,.78),stripe(y+(x-.62)*.55,.0,.022)*smoothstep(.28,.42,x)*(1.-smoothstep(.62,.74,x)));
      // About a third of a shoal are males, flushed magenta over the orange.
      pigment=mix(pigment,vec3(.80,.22,.55),step(.66,fishSeed.x)*.55*smoothstep(-.4,.3,y));
    #elif FISH_PATTERN == 3
      float a=x+y*.34;
      float bars=max(stripe(a,.57,.084),max(stripe(a,.07,.077),stripe(a,-.43,.094)));
      pigment=mix(pigment,darkColor,bars);
      float dots=pow(max(0.,sin(x*51.+sin(y*29.))*sin(y*43.+z*18.)),12.);
      pigment=mix(pigment,paleColor,dots*.90*tankTextured);
    #elif FISH_PATTERN == 4
      pigment=mix(paleColor,baseColor,smoothstep(-.1,.16,y));
      pigment=mix(pigment,darkColor,smoothstep(.04,.2,y)*.78);
      pigment=mix(pigment,paleColor,stripe(y,-.02,.034)*.48);
      // A row of dark spots along the flank.
      pigment=mix(pigment,darkColor,stripe(y,.075,.032)*pow(max(0.,sin(x*21.)),10.)*.85*(1.-smoothstep(.2,.5,x)));
      pigment*=1.+.23*pattern;
    #elif FISH_PATTERN == 5
      float mottling=sin(x*14.+sin(y*23.)+z*6.)*sin(y*18.-x*12.+z*15.);
      pigment=mix(pigment,darkColor,smoothstep(.14,.72,mottling)*.69+.15*smoothstep(-.04,.2,y));
    #elif FISH_PATTERN == 6
      float red=(1.-smoothstep(-.02,.06,x))*(1.-smoothstep(-.04,.04,y))*.95;
      float neon=stripe(y,.069+sin(x*.99)*.029,.042)*(1.-smoothstep(.65,.88,x));
      pigment=mix(mix(baseColor,darkColor,red),paleColor,neon*.96);
    #elif FISH_PATTERN == 7
      float bands=pow(.5+.5*cos(x*25.+sin(y*8.+x*3.)*.9),3.);
      float contour=pow(.5+.5*sin(y*40.+cos(x*9.)*2.8),5.);
      pigment=mix(mix(baseColor,paleColor,contour*.45),darkColor,.46*bands);
    #elif FISH_PATTERN == 8
      float band=stripe(y,.078+sin(x*2.)*.13,.125);
      pigment=mix(mix(baseColor,paleColor,belly*.66),darkColor,band*.77);
      // Two rows of bony plates catch the light as fine vertical seams.
      pigment*=1.-.18*(1.-smoothstep(.0,.08,abs(fract(x*9.)-.5)-.38))*tankTextured;
    #elif FISH_PATTERN == 9
      pigment=mix(baseColor,paleColor,.48*belly);
      pigment=mix(pigment,darkColor,smoothstep(.32,.49,y)*.58);
      // At night a yellow tang dulls and shows a pale band along its flank.
      pigment=mix(pigment,pigment*vec3(.62,.60,.52),tankNight*.8);
      pigment=mix(pigment,vec3(.86,.84,.72),tankNight*stripe(y,.02,.07)*(1.-smoothstep(.35,.6,x))*.7);
    #elif FISH_PATTERN == 20
      float bars=smoothstep(.56,.7,.5+.5*cos(x*14.5+y*2.2+sin(6.*y)*.35));
      pigment=mix(mix(baseColor,paleColor,(1.-smoothstep(.25,.7,x))*.0+smoothstep(.45,.85,x)*.45),darkColor,bars*.94);
    #elif FISH_PATTERN == 10 || FISH_PATTERN == 13 || FISH_PATTERN == 14
      float bands=pow(.5+.5*cos(x*(FISH_PATTERN == 10 ? 27. : 18.) + y*3. + sin(7.*y)*.65),5.);
      pigment=mix(baseColor,FISH_PATTERN == 14 ? paleColor : darkColor,bands*.86);
      #if FISH_PATTERN == 10
        pigment=mix(pigment,paleColor,pow(bands,4.)*.84);
        // The rear of the body under the dorsal turns blue, dotted with pale points.
        float rear=smoothstep(.12,.3,y)*(1.-smoothstep(-.35,.05,x));
        pigment=mix(pigment,mix(darkColor,paleColor,pow(max(0.,sin(x*60.)*sin(y*55.)),8.)*tankTextured),rear*.85);
      #elif FISH_PATTERN == 14
        pigment=mix(pigment,darkColor,max(stripe(x,.68,.062),stripe(x,-.50,.07)*smoothstep(.11,.33,y)));
      #endif
    #elif FISH_PATTERN == 11
      float maze=sin(x*17.+sin(y*32.)*2.) * cos(y*27.+sin(x*15.)*1.7);
      pigment=mix(baseColor,paleColor,smoothstep(.18,.61,maze));
      pigment=mix(pigment,darkColor,smoothstep(.67,.86,maze)*.68);
    #elif FISH_PATTERN == 12
      pigment=mix(paleColor,baseColor,smoothstep(-.3,.17,x+y*.29));
      pigment=mix(pigment,darkColor,smoothstep(.17,.37,y)*.68);
      // A dark line runs back through the eye.
      pigment=mix(pigment,vec3(.10,.05,.14),stripe(y-(x-.7)*.32,.1,.018)*smoothstep(.5,.62,x));
    #elif FISH_PATTERN == 15
      float band=max(stripe(x+y*.49,.66,.13),stripe(x+y*.62,-.14,.25));
      pigment=mix(mix(baseColor,paleColor,stripe(x+y*.2,-.49,.28)),darkColor,band);
      // An orange saddle on the snout.
      pigment=mix(pigment,vec3(.95,.52,.16),smoothstep(.78,.86,x)*smoothstep(-.02,.06,y)*.9);
    #elif FISH_PATTERN == 16
      // A guppy: a small olive-grey body; the colour is in the tail.
      float iridescence=mix(.5,.5+.5*cos(x*27.+y*17.+z*13.),tankTextured);
      pigment=mix(vec3(.46,.48,.40),baseColor,(.18+.25*iridescence)*smoothstep(-.6,-.2,-x));
    #elif FISH_PATTERN == 17
      // A betta: the whole body in its colour with a metallic sheen across the scales.
      float sheen=mix(.2,pow(.5+.5*cos(x*31.+y*23.+z*9.),3.),tankTextured);
      vec3 coat=fishSeed.x<.45 ? vec3(.78,.10,.16) : baseColor;
      pigment=mix(coat*.82,mix(coat,paleColor,.35),sheen*.6)*(1.+.25*sheen);
    #elif FISH_PATTERN == 18
      pigment=mix(mix(baseColor,mix(paleColor,baseColor*1.1,tankNight*.75),smoothstep(.39,.71,x)),darkColor,
        (1.-smoothstep(-.66,-.49,x)) * pow(.5+.5*cos(y*47.),3.));
    #elif FISH_PATTERN == 23
      // A yellow watchman goby: yellow, paler below and a little darker in faint saddles over the back,
      // freckled with small pale blue spots ringed in dark, closer together on the head.
      float saddle=smoothstep(.55,.95,.5+.5*cos(x*15.+.8))*smoothstep(-.05,.25,y);
      pigment=mix(mix(baseColor,min(baseColor*1.15+vec3(.08),vec3(1.)),belly*.5),darkColor,saddle*.3);
      float headward=smoothstep(.3,.62,x);
      vec2 cell=vec2(x,y)*mix(6.5,10.,headward);
      cell.y+=floor(cell.x)*.5+fishSeed.x*2.;
      float spot=length(fract(cell)-.5);
      pigment=mix(pigment,darkColor,(1.-smoothstep(.17,.24,spot))*.35);
      pigment=mix(pigment,paleColor,1.-smoothstep(.1,.16,spot));
    #else
      float islands=sin(x*8.+y*3.+z+fishSeed.x*6.28)*cos(x*4.-y*11.+fishSeed.y*6.28)+.32*sin(x*23.+y*19.+fishSeed.z*6.28);
      pigment=mix(baseColor,paleColor,smoothstep(-.2,.24,islands)*(FISH_PATTERN == 21 ? 1. : .62));
      pigment=mix(pigment,darkColor,pow(belly,5.)*.19);
    #endif
    if (region > 2.5) {
      if (region > 4.5) return vec3(.96,.99,1.);
      if (region > 3.5) return pupilColor;
      return irisColor;
    }
    // The lips: a dark line back from the snout's tip, slanting with the mouth.
    if (region < .5) {
      vec2 lipFrom=body.xy-fishMouth.xy, lipWay=-vec2(cos(fishMouth.z),sin(fishMouth.z));
      float lip=1.-smoothstep(.006,.014,length(lipFrom-lipWay*clamp(dot(lipFrom,lipWay),0.,fishMouth.w)));
      pigment=mix(pigment,darkColor*.3,lip*.8);
    }
    if (region>.5) {
      // Rays fan out from the fin's root to its margin.
      float rays=mix(.31,pow(abs(sin(finCoord.x*(region<1.5 ? 56. : region<2.15 ? 50. : 30.)+sin(finCoord.y*3.)*.4)),6.),tankTextured);
      vec3 fin=mix(pigment,paleColor,.17)*(.67+.33*rays);
      #if FISH_PATTERN == 1
        fin = region < 1.5 ? paleColor*(.76+.19*rays) : mix(darkColor,baseColor,.28+.18*rays);
      #elif FISH_PATTERN == 3
        fin = mix(darkColor,paleColor,pow(abs(sin(y*55.+x*23.)*cos(x*36.)),11.)*tankTextured);
      #elif FISH_PATTERN == 0
        fin = baseColor*(.86+.14*rays);
      #elif FISH_PATTERN == 16
        // Every male guppy's tail is its own: spotted, veiled or mosaic, in its own hues.
        float dots=pow(max(0.,sin(x*40.+sin(y*30.)+fishSeed.x*9.)*sin(y*37.+fishSeed.y*7.)),6.);
        vec3 hue=mix(mix(paleColor,vec3(.95,.25,.30),fishSeed.z),vec3(.25,.55,1.),fishSeed.x*fishSeed.y);
        float mosaic=step(.66,fishSeed.y)*pow(abs(sin(x*31.+fishSeed.z*5.)*sin(y*27.)),3.);
        float streaks=pow(abs(sin(y*29.+x*7.)),8.)*.63*(1.-step(.33,fishSeed.x)*.6)*tankTextured;
        fin=mix(mix(baseColor,hue,.68),darkColor,max(max(streaks,dots*.8),mosaic*.7));
        // A female's fins are a plain grey.
        if (fishSeed.x > .62) fin = vec3(.50,.52,.46)*(.82+.18*rays);
      #elif FISH_PATTERN == 13
        if (region > 1.5 && region < 2.15) fin=mix(fin,mix(vec3(.12,.30,.85),vec3(.02,.02,.04),smoothstep(.75,.92,finCoord.y)),smoothstep(.62,.8,finCoord.y));
      #elif FISH_PATTERN == 12
        if (region > 1.5 && region < 2.15 && y>0.) fin=mix(fin,vec3(.03,.02,.04),1.-smoothstep(.06,.11,length(vec2(x-.42,(finCoord.y-.45)*.3))));
      #elif FISH_PATTERN == 15
        if (region < 1.5) fin=mix(fin,vec3(.04,.04,.05),.88);
      #elif FISH_PATTERN == 18
        // A rummy nose's tail: black bars along each lobe and down the middle, white between them.
        if (region < 1.5) fin=mix(vec3(.93,.95,.93),vec3(.03,.03,.035),step(.5,fract(abs(finCoord.x-.5)*4.4+.25)));
      #elif FISH_PATTERN == 23
        // A goby's fins are yellow with a few pale blue spots.
        fin=mix(baseColor*(.82+.18*rays),paleColor,(1.-smoothstep(.1,.16,spot))*.7);
      #elif FISH_PATTERN == 17
        // Long flowing fins: the body colour deepening along dark rays, paler at the trailing edge.
        fin=mix(coat*.9,coat*.35,mix(.12,pow(abs(sin(y*36.+x*5.)),10.),tankTextured)*.55);
        fin=mix(fin,paleColor,smoothstep(-.9,-1.25,x)*.45);
      #endif
      pigment=fin;
    }
    float ripples=pow(.5+.5*sin(x*14.+y*11.+tankTime*.48+sin(z*10.+tankTime*.74)),12.);
    float gill=region<.5 ? stripe(x+.28*y+1.2*y*y,.53,.021) * (1.-smoothstep(.14,.32,abs(y))) : 0.;
    return pigment*skin*(1. + ripples*.36*tankLight)*(1.-gill*.32);
  }
`;

const nightFishShader = /* glsl */`
  uniform float tankNeon;
  varying float fishBeat;
  vec3 nightMarkings(vec3 body, vec3 anatomy, float region) {
    if (tankNight<=0.) return vec3(0.);
    float x=fishSpan.x-anatomy.x*fishSpan.y, h=(region<.5 ? flankHeight(anatomy.y) : body.y)/bodySize.x;
    #if FISH_PATTERN == 2 || FISH_PATTERN == 12 || FISH_PATTERN == 17 || FISH_PATTERN == 19
      vec3 core=vec3(1.37,.16,.73), tip=vec3(.39,.30,1.56);
    #elif FISH_PATTERN == 0 || FISH_PATTERN == 8 || FISH_PATTERN == 9 || FISH_PATTERN == 21
      vec3 core=vec3(.10,1.34,.75), tip=vec3(.12,.55,1.43);
    #elif FISH_PATTERN == 5 || FISH_PATTERN == 7 || FISH_PATTERN == 11 || FISH_PATTERN == 13
      vec3 core=vec3(.26,.64,1.52), tip=vec3(1.32,.19,.70);
    #else
      vec3 core=vec3(.08,1.10,1.43), tip=vec3(.49,.29,1.55);
    #endif
    float pulse=tankNight*tankNeon*(.9+.1*sin(tankTime*.76+fishBeat*.17+x*3.1));
    if (region>2.5) return region<3.5 ? core*pulse*.42 : vec3(0.);
    if (region>.5) {
      float rays=pow(.5+.5*cos(finCoord.x*(region<1.5 ? 63. : 53.)),5.);
      float edge=smoothstep(.84,.98,finCoord.y);
      float ribs=rays*smoothstep(.32,.68,finCoord.y);
      return mix(core,tip,finCoord.y)*pulse*(edge*.95+ribs*.55);
    }
    float flank=smoothstep(.19,.62,abs(body.z)/bodySize.y);
    body.y=h*bodySize.x;
    float trunk=smoothstep(-.73,-.55,x)*(1.-smoothstep(.43,.67,x));
    float mid=.07+.085*sin(x*4.3);
    float ribbon, beads;
    #if FISH_PATTERN == 0
      float band=x+body.y*.19+cos(body.y*10.+x*4.)*.04;
      float rim=min(abs(abs(band-.46)-.099),min(abs(abs(band+.03)-.111),abs(abs(band+.61)-.081)));
      ribbon=1.-smoothstep(.016,.039,rim);
    #elif FISH_PATTERN == 3 || FISH_PATTERN == 7 || FISH_PATTERN == 10 || FISH_PATTERN == 13 || FISH_PATTERN == 14 || FISH_PATTERN == 15 || FISH_PATTERN == 20
      float band=.5+.5*cos(x*(FISH_PATTERN==7 || FISH_PATTERN==10 ? 25. : 17.)+h*1.35+.66*sin(h*3.6));
      ribbon=smoothstep(.78,.97,band)*smoothstep(-.5,.12,h);
    #elif FISH_PATTERN == 5 || FISH_PATTERN == 11 || FISH_PATTERN == 16 || FISH_PATTERN == 21
      float maze=sin(x*14.+sin(h*4.6)*1.6)+.61*cos(h*8.3+2.1*sin(x*6.));
      ribbon=1.-smoothstep(.10,.36,abs(maze));
    #else
      ribbon=1.-smoothstep(.047,.16,abs(h-mid));
    #endif
    // Paired lateral photophores and a crescent on the gill cover are common to each family.
    float row=abs(h-mid+.31+.055*cos(x*14.));
    beads=(1.-smoothstep(.052,.15,row))*smoothstep(.13,.74,cos(x*34.));
    float gill=(1.-smoothstep(.015,.048,abs(x+.28*body.y+1.2*body.y*body.y-.53)))
      *(1.-smoothstep(.24,.70,abs(h)));
    return pulse*flank*(core*(ribbon*trunk+gill*.8)+tip*beads*trunk*1.45);
  }
`;

// A species' material. Its fish are drawn as instances, each with its own stroke, pose and seed; a lone
// specimen (for portraits) takes them as uniforms instead.
function fishMaterial(resources, species, uniforms, { snoutTip, span }, alone = null) {
  const material=resources.keep(new THREE.MeshStandardMaterial({ color:'#fff', roughness:.43, metalness:.085, side:THREE.DoubleSide }));
  const [baseColor,paleColor,darkColor]=species.palette.map(color=>({ value:new THREE.Color(color) }));
  // Without an iris colour of its own, the eye is a dark ring tinted with the pale colour.
  const iris=species.iris ? new THREE.Color(species.iris) : new THREE.Color(.02,.029,.039).lerp(paleColor.value,.43);
  const [slant,lips]=LIPS[species.mouth] ?? LIPS.terminal;
  // The species' own finish and form, shared by all its fish.
  const look={ baseColor, paleColor, darkColor, irisColor:{ value:iris }, pupilColor:{ value:new THREE.Color(species.pupil) },
    fishSkin:{ value:new THREE.Vector4(species.scales,species.gloss,species.silver,species.gape) },
    fishSwim:{ value:new THREE.Vector2(...species.swim) },
    fishMouth:{ value:new THREE.Vector4(snoutTip[0],snoutTip[1],slant,lips*species.gape) },
    fishSpan:{ value:new THREE.Vector2(...span) },
    bodySize:{ value:new THREE.Vector2(...species.shape.slice(0,2)) } };
  material.userData.look=look;
  material.defines={ FISH_PATTERN:species.pattern, FISH_EDGE:Math.round((species.edge ?? 0)*100) };
  material.userData.habitatFinish='fish';
  material.customProgramCacheKey=()=>`aquarium-fish-${species.pattern}-${species.speed}-${species.edge ?? 0}`;
  material.onBeforeCompile=(shader)=>{
    Object.assign(shader.uniforms,uniforms,look);
    if (alone) Object.assign(shader.uniforms,{ fishStroke:{ value:alone.stroke }, fishPose:{ value:alone.pose },
      fishIndividual:{ value:new THREE.Vector3(...alone.seed) } });
    shader.uniforms.tankNeon ??= { value: 1 };
    shader.uniforms.tankTextured ??= { value: 1 };
    shader.vertexShader = /* glsl */`
      attribute float fishPart;
      attribute vec2 finUv;
      attribute vec3 fishAnatomy;
      varying vec3 anatomy;
      varying vec2 finCoord;
      varying float fishRegion;
      varying vec3 fishBody;
      varying vec3 fishWorld;
      varying vec3 fishSeed;
      varying float fishBeat;
      // Each fish's own: its swimming stroke (phase, effort, bend, lead), its pose (fins spread, jaw
      // dropped, a female guppy's tail) and its seed for its own markings.
      #ifdef USE_INSTANCING
        attribute vec4 fishStroke;
        attribute vec4 fishPose;
        attribute vec3 fishIndividual;
      #else
        uniform vec4 fishStroke;
        uniform vec4 fishPose;
        uniform vec3 fishIndividual;
      #endif
      uniform vec2 fishSwim;
      uniform vec4 fishMouth;
    ` + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */`
      #include <begin_vertex>
      fishBody = position;
      anatomy = fishAnatomy;
      fishRegion = fishPart;
      finCoord = finUv;
      fishSeed = fishIndividual;
      fishBeat = fishStroke.x;
      vec4 swimStroke = fishStroke;
      // A displaying betta spreads its tail, dorsal and anal fins and flares its gill covers out.
      if (fishPose.x > 0.) {
        if (fishPart > .5 && fishPart < 1.5) transformed.y *= 1. + fishPose.x*.3*finUv.y;
        if (fishPart > 1.5 && fishPart < 2.15) transformed.y += sign(position.y)*finUv.y*fishPose.x*.14;
        if (fishPart < .5) transformed.z += sign(position.z)*fishPose.x*.07*smoothstep(.36,.46,position.x)
          *(1.-smoothstep(.52,.62,position.x))*(1.-smoothstep(.12,.3,abs(position.y)));
      }
      // A gulping koi drops its lower jaw, below the corner of its mouth.
      if (fishPose.y > 0. && fishPart < .5) transformed.y -= fishPose.y*.1*smoothstep(fishMouth.x-.22,fishMouth.x,position.x)
        *(1.-step(fishMouth.y-.005,position.y));
      // A female guppy's tail is short and small. The vertex stage reads no defines: shadow passes
      // compile it without them.
      if (fishPose.z > .5 && fishPart > .5 && fishPart < 1.5) {
        transformed.x = -.77 + (transformed.x + .77)*.5;
        transformed.y *= .62;
      }
      // The body wave, as wide and as long as the species swims it.
      float swing = pow(1.-smoothstep(-1.13,.52,position.x),1.8)*fishSwim.x;
      transformed.z += swing*mix(.042,.225,swimStroke.y)*sin(swimStroke.x - position.x*fishSwim.y);
      float bendArm = position.x-.08;
      transformed.z += swimStroke.z*bendArm*bendArm*.46;
      // The head leads into a turn: it swings towards the new course before the body follows.
      float lead = max(0., position.x+.12);
      transformed.z += swimStroke.w*lead*lead*.62;
      // Paired fins row with the stroke and fan faster when the fish hovers; on the inside of a turn
      // the fin flares out to brake and pivot the body.
      if (fishPart>2.15 && fishPart<2.5) {
        float side = sign(position.z);
        float reach = finUv.y;
        float beat = swimStroke.x*.55 + side*.5;
        float fan = .045 + .085*(1.-swimStroke.y);
        transformed.z += side*reach*(fan*(.55+.45*sin(beat)) + max(0.,side*swimStroke.z)*.34);
        transformed.x -= reach*fan*.9*cos(beat);
      }
      // Dorsal and anal fins ripple along their length with each stroke.
      if (fishPart>1.5 && fishPart<2.15) transformed.z += finUv.y*(.028+.045*swimStroke.y)*sin(swimStroke.x*1.15 - position.x*6.);
      // The trailing edge of the tail lags a little behind the body wave.
      if (fishPart>.5 && fishPart<1.5) transformed.z += finUv.y*(.025+.05*swimStroke.y)*sin(swimStroke.x - position.x*fishSwim.y - 1.1);
      vec4 fishPlace = vec4(transformed,1.);
      #ifdef USE_INSTANCING
        fishPlace = instanceMatrix*fishPlace;
      #endif
      fishWorld = (modelMatrix*fishPlace).xyz;
      if (fishPart>1.5 && fishPart<2.5) transformed.y -= mix(.026,.046,swimStroke.y)*sin(swimStroke.x + position.x*3.)*abs(position.z)*3.;
    `);
    shader.fragmentShader = pigmentShader + nightFishShader + /* glsl */`
      uniform float tankFlow;
      uniform float surfaceHeight;
      varying vec3 fishWorld;
      varying vec3 anatomy;
      // Dappled sunlight from the moving surface falls on the upper flank of each fish.
      float fishCaustic(vec3 p) {
        float beat=tankTime*(.5+tankFlow*.7);
        vec2 q=p.xz*1.35+vec2(sin(p.z*.9+beat*.43),cos(p.x*.8-beat*.37))*.8;
        float a=abs(sin(q.x+cos(q.y*1.21)*.7)), b=abs(sin(q.y*1.13-q.x*.41+beat*.21));
        float depthFade=smoothstep(-1.,surfaceHeight,p.y);
        return pow(1.-min(a,b),10.)*depthFade;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
      #include <color_fragment>
      diffuseColor.rgb *= paintFish(fishBody,anatomy,fishRegion);
      #if FISH_EDGE > 0
        // A dark margin rims the fins and tail.
        if (fishRegion>.5 && fishRegion<2.5) diffuseColor.rgb=mix(diffuseColor.rgb,darkColor,smoothstep(.7,.84,anatomy.z)*float(FISH_EDGE)/100.);
      #endif
      float skyward=clamp(dot(normalize(vNormal),normalize((viewMatrix*vec4(0.,1.,0.,0.)).xyz)),0.,1.);
      diffuseColor.rgb *= 1.+fishCaustic(fishWorld)*skyward*tankLight*.55;
    `).replace('#include <emissivemap_fragment>', /* glsl */`
      #include <emissivemap_fragment>
      totalEmissiveRadiance+=nightMarkings(fishBody,anatomy,fishRegion);
    `).replace('#include <roughnessmap_fragment>', /* glsl */`
      #include <roughnessmap_fragment>
      float scaleFlash=mix(.64,abs(sin(fishBody.x*77. + sin(fishBody.y*56.)*.61)),tankTextured);
      float facing=abs(dot(normalize(vNormal), normalize(vViewPosition)));
      // Glossier skin is smoother; the neutral gloss keeps the usual sheen.
      roughnessFactor=fishRegion > 2.5 ? .19 : (mix(.23,.54,facing)+scaleFlash*.047)*(1.5-fishSkin.y);
    `).replace('#include <metalnessmap_fragment>', /* glsl */`
      #include <metalnessmap_fragment>
      // A silvery flank mirrors its surroundings; fins and eyes stay as they are.
      if (fishRegion < .5) metalnessFactor += fishSkin.z*.4*(1.-smoothstep(.3,.8,-fishBody.y/max(.01,bodySize.x)));
    `);
  };
  return material;
}

// Thin parts (filaments, barbels, a second tail, small spines, pelvic fins) and the finer shaping of the
// head and mouth do not change how much room a fish needs to swim: its clearance comes from the plain
// body and fins. An angelfish's long pelvic filaments and a spiny dorsal belong to that outline.
const DRAWN_ONLY = ['lyre','pelvic','barbels','twin','spines','adipose','snout','pectoralScale','dorsalRay','fork','trailing',
  'mouth','gape','forehead','headWidth','keel'];
function clearanceGeometry(species, geometry) {
  const plain = { ...species };
  for (const key of DRAWN_ONLY) plain[key] = NEUTRAL[key];
  plain.pelvic = species.fins === 'filaments' ? species.pelvic : 0;
  plain.spines = species.spines.filter((spine) => spine === 'dorsal');
  const reference = fishGeometry(plain, false);
  reference.userData.disposable = true;
  geometry.userData.clearanceBox = reference.boundingBox.clone();
  return reference;
}

function swimClearance(geometry) {
  const vertices=geometry.attributes.position;
  let radius=0, height=0;
  for (let i=0; i<vertices.count; i++) {
    const x=vertices.getX(i), y=vertices.getY(i), z=Math.abs(vertices.getZ(i))+.225;
    // Allow clearance for the deformed fins, bank and pitch while turning.
    radius=Math.max(radius,Math.hypot(x,y,z));
    height=Math.max(height,Math.abs(y)+Math.abs(x)*.423+z*.375);
  }
  const {min,max}=geometry.boundingBox;
  const contact={center:(min.x+max.x)*.5,half:[(max.x-min.x)*.5,
    Math.max(-min.y,max.y)+.08,Math.max(-min.z,max.z)+.225]};
  if (geometry.userData.disposable) geometry.dispose();
  return { radius:radius+.065, height, nose:.74, contact };
}

export function makeFish(scene, resources, uniforms, settings, random, width, landmarks, food, options) {
  const movement = makeFishMotion(width,landmarks,food,options);
  // Keep enough room to pass in a tall, narrow tank as well as in the panorama.
  const tankScale=THREE.MathUtils.clamp(.57+width*.085,.66,1);
  // All the fish of a species are drawn in one call: an instanced mesh shares the species' geometry and
  // material, and each instance carries its fish's place, stroke, pose and seed. The motion moves each
  // fish's own mesh, which only the point lights' shadows draw, and the school copies the fish into the
  // instances after every step.
  const school=new THREE.Group(), kinds=[];
  school.name='fish school';
  for (const id of Object.keys(FISH)) {
    const count=settings.stock[id];
    if (!count) continue;
    const species=fishForm(id);
    const geometry=resources.keep(fishGeometry(species,settings.quality ?? 'balanced'));
    for (const [name,size] of [['fishStroke',4],['fishPose',4],['fishIndividual',3]])
      geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(count*size),size).setUsage(THREE.DynamicDrawUsage));
    const drawn=new THREE.InstancedMesh(geometry,fishMaterial(resources,species,uniforms,geometry.userData),count);
    drawn.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    drawn.name=id;
    // As with the invertebrates' batches (aquarium-batches.mjs), the camera and the sun's shadow see the
    // instances, and the shadows of the glowing animals' point lights see each fish on its own: a cube of
    // shadow is drawn six times, and a lone fish only in the sides it falls in.
    drawn.layers.set(FAUNA_BATCH_LAYER);
    school.add(drawn);
    const meshes=Array.from({length:count},(_, index)=>{
      // Each individual's own patches come from its place in the shoal, leaving the tank's draws alone.
      const seed=[0,1,2].map(k=>{ const v=Math.sin((index+1)*(12.9898+k*7.31)+settings.seed*.001+id.length*3.7)*43758.5453; return v-Math.floor(v); });
      const stroke=new THREE.Vector4(), pose=new THREE.Vector4(0,0,Number(id==='guppy' && seed[0]>.62),0);
      const mesh=placeMesh(scene,geometry,fishMaterial(resources,species,uniforms,geometry.userData,{ stroke, pose, seed }),0,0,0,
        tankScale*species.size*(.78+random()*.42));
      mesh.layers.set(FAUNA_PART_LAYER);
      mesh.name=id;
      mesh.userData.swimStroke=stroke;
      mesh.userData.pose=pose;
      // How far the fins are spread and the mouth opened for a display or a gulp, set by the motion.
      mesh.userData.display=new THREE.Vector2();
      mesh.userData.seed=seed;
      // About a third of the guppies are females, with a short plain tail; the males court them.
      if (id==='guppy') mesh.userData.female=seed[0]>.62;
      const glowColor=[2,12,17,19].includes(species.pattern)?'#fd79bf':[0,8,9,21].includes(species.pattern)?'#53ebba':
        [5,7,11,13].includes(species.pattern)?'#679fff':'#52d4ed';
      // A glowing fish lights the sand, rock and coral it swims over within about two body lengths
      // of the bottom, fading with distance and adding to the colour the colonies already cast.
      options?.emitters?.push({position:mesh.position,color:new THREE.Color(glowColor),
        radius:4.2*species.size,power:3.2*species.size,visible:()=>mesh.visible});
      return mesh;
    });
    kinds.push({ drawn, meshes });
    movement.add(id,species,meshes,random,swimClearance(clearanceGeometry(species,geometry)));
  }
  if (kinds.length) scene.add(school);
  // The fish in view become the species' instances, in order; the ones out of view are not drawn.
  function show() {
    for (const { drawn, meshes } of kinds) {
      const { fishStroke, fishPose, fishIndividual } = drawn.geometry.attributes;
      let shown=0;
      for (const mesh of meshes) {
        const { swimStroke:stroke, display, female, seed, pose }=mesh.userData;
        pose.set(display.x,display.y,female ? 1 : 0,0);
        if (!mesh.visible) continue;
        mesh.updateMatrix();
        drawn.setMatrixAt(shown,mesh.matrix);
        fishStroke.setXYZW(shown,stroke.x,stroke.y,stroke.z,stroke.w);
        fishPose.setXYZW(shown,display.x,display.y,female ? 1 : 0,0);
        fishIndividual.setXYZ(shown,seed[0],seed[1],seed[2]);
        shown++;
      }
      drawn.count=shown;
      drawn.instanceMatrix.needsUpdate=fishStroke.needsUpdate=fishPose.needsUpdate=fishIndividual.needsUpdate=true;
      // The instances move every frame: the bounds the cameras cull with move with them.
      drawn.computeBoundingSphere();
    }
  }
  show();
  const rays=makeRays(scene,resources,uniforms,random,settings.stock.ray,settings.quality);
  if (!rays.length) return Object.assign((delta,day)=>{ movement.draw(delta,day); show(); },{ startle:movement.startle, school });
  // The rays' eyes, turrets and spiracles are batched like the invertebrates' parts; the tank commits them.
  const batches=faunaBatches(scene,rays.map(({node})=>node),resources);
  for (const {node} of rays) node.scale.multiplyScalar(tankScale);
  movement.add('ray',{pattern:22,speed:.64},rays.map(({node})=>node),random,
    {radius:1.83,height:1.05,nose:.45,contact:{center:-.45,half:[1.31,.55,1.47]}});
  return Object.assign((delta,day)=>{
    movement.draw(delta,day);
    show();
    // The rays bank and bend into their turns and bury themselves where they settle.
    for (const ray of rays) ray.animate(delta,options?.swimmingContacts?.get(ray.node),options?.puff);
  },{ startle:movement.startle, school, commit:batches.commit, batches });
}

// One fish of a species on its own, for portraits and side-by-side checks outside the tank.
export function fishSpecimen(resources, uniforms, id, quality = 'balanced', seed = [.3, .6, .2]) {
  const species = fishForm(id);
  if (!species) return null;
  const stroke = new THREE.Vector4(), pose = new THREE.Vector4(0, 0, Number(id === 'guppy' && seed[0] > .62), 0);
  const geometry = resources.keep(fishGeometry(species, quality));
  const mesh = new THREE.Mesh(geometry, fishMaterial(resources, species, uniforms, geometry.userData, { stroke, pose, seed }));
  mesh.userData.swimStroke = stroke;
  return mesh;
}

export const FISH_IDS = Object.keys(FISH);
