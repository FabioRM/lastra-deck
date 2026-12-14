import * as THREE from '../../node_modules/three/build/three.module.js';
import { faunaCount, faunaDetail, faunaDice, faunaRings, placeInstances, placeMesh, waterLit } from './aquarium-materials.mjs';
import { addFaunaEmission } from './aquarium-fauna-glow.mjs';
import { poseEaser } from './aquarium-pose-ease.mjs';

// The eleven crustaceans of the aquarium. Each one has its own body plan, so no two share a silhouette:
// shrimps are drawn along an axis that arches (cherry), stretches into a long rostrum (blue velvet),
// stands tall on long legs (cleaner) or ends in a blunt hood over the eyes (pistol); lobsters carry
// thick spiny antennae and no claws, crayfish broad claws on a smooth shell; crabs differ in the outline
// of the carapace, the length of the legs and the shape of the claws.
//
// Body samples are [x, y, half-height, half-width] from the tip of the head to the base of the tail fan,
// in the animal's frame: x forward, y up from the sand, z to its right.
export const CRUSTACEANS = {
  cleaner: { form:'shrimp', night:'#8cf7ff', pattern:'cleaner',
    colors:['#e8a43c','#c41f27','#f6f1e8'], fanColors:['#c8262c','#f7f3ea'], legColors:['#f1e7da','#c94738'],
    axis:[[.40,.36,.006,.006],[.33,.355,.02,.015],[.26,.346,.085,.07],[.17,.34,.125,.094],[.06,.345,.138,.10],
      [-.05,.35,.134,.097],[-.15,.345,.124,.088],[-.25,.33,.11,.078],[-.34,.31,.09,.065],[-.42,.285,.068,.052],
      [-.49,.262,.046,.036],[-.53,.248,.03,.026]],
    abdomen:.42, fan:{x:-.555,y:.242,size:1.12,tilt:.18},
    legs:{count:5,hips:[.17,.09,.01,-.07,-.15],y:.27,z:.07,reach:.2,knee:.36,width:.014,splay:.4,lift:.06},
    antennae:[{length:1.25,color:'#fbf7f2',up:.55,spread:.38,opacity:.95},{length:.42,color:'#f6efe4',up:.2,spread:.2,opacity:.8}],
    eyes:{x:.25,y:.40,z:.065,r:.034,stalk:.04}, chelipeds:{x:.22,y:.25,length:.2,color:'#f3e2cf'} },
  cherry: { form:'shrimp', night:'#ff89b6', pattern:'cherry', variants:3,
    colors:['#b0141d','#e48b84','#f2c02e'], fanColors:['#9f121b','#d9776f'], legColors:['#c7363a','#e9a39a'],
    axis:[[.30,.27,.005,.005],[.25,.262,.018,.014],[.19,.25,.072,.062],[.11,.255,.10,.088],[.03,.268,.112,.095],
      [-.05,.283,.11,.092],[-.12,.29,.10,.084],[-.19,.276,.085,.071],[-.25,.245,.068,.057],[-.29,.205,.05,.043],
      [-.315,.165,.034,.03]],
    abdomen:.40, fan:{x:-.33,y:.148,size:.8,tilt:.75},
    legs:{count:5,hips:[.12,.06,0,-.06,-.12],y:.2,z:.05,reach:.13,knee:.23,width:.011,splay:.35,lift:.05},
    antennae:[{length:.55,color:'#d9786f',up:.35,spread:.3,opacity:.75},{length:.2,color:'#e9a39a',up:.15,spread:.18,opacity:.7}],
    eyes:{x:.17,y:.29,z:.058,r:.03,stalk:.025}, chelipeds:{x:.16,y:.19,length:.13,color:'#c7363a'} },
  blueShrimp: { form:'shrimp', night:'#789eff', pattern:'velvet',
    colors:['#1f4fa6','#122f6a','#78aef0'], fanColors:['#13306b','#2d5fb0'], legColors:['#2a5ab0','#183d7f'],
    axis:[[.45,.285,.004,.004],[.37,.27,.008,.007],[.29,.252,.02,.016],[.215,.24,.068,.057],[.12,.238,.087,.073],
      [.02,.238,.091,.075],[-.08,.236,.086,.07],[-.18,.23,.075,.062],[-.27,.22,.063,.052],[-.35,.205,.05,.042],
      [-.42,.19,.036,.031],[-.46,.182,.026,.023]],
    abdomen:.47, fan:{x:-.49,y:.176,size:.86,tilt:.22},
    legs:{count:5,hips:[.13,.06,-.01,-.08,-.15],y:.19,z:.05,reach:.14,knee:.23,width:.011,splay:.35,lift:.05},
    antennae:[{length:.85,color:'#5d86c9',up:.3,spread:.3,opacity:.8},{length:.25,color:'#7fa3db',up:.15,spread:.16,opacity:.7}],
    eyes:{x:.2,y:.275,z:.05,r:.028,stalk:.025}, chelipeds:{x:.18,y:.18,length:.14,color:'#2a5ab0'} },
  pistol: { form:'shrimp', night:'#d596ff', pattern:'pistol',
    colors:['#e1682a','#f5ecdc','#b9471d'], fanColors:['#e1682a','#f5ecdc'], legColors:['#f2e3cf','#e1682a'],
    axis:[[.29,.20,.045,.055],[.27,.204,.075,.085],[.20,.21,.098,.10],[.10,.214,.108,.104],[0,.214,.11,.103],
      [-.10,.21,.104,.096],[-.20,.20,.094,.087],[-.29,.188,.08,.074],[-.37,.172,.06,.056],[-.43,.16,.04,.04]],
    abdomen:.42, hood:true, fan:{x:-.46,y:.156,size:1,tilt:.15},
    legs:{count:4,hips:[.08,0,-.08,-.16],y:.14,z:.07,reach:.15,knee:.19,width:.015,splay:.4,lift:.045},
    antennae:[{length:.5,color:'#f1c9a3',up:.3,spread:.28,opacity:.8},{length:.2,color:'#f5e2cc',up:.15,spread:.15,opacity:.7}],
    eyes:{x:.255,y:.235,z:.045,r:.028,stalk:0,hidden:true},
    claws:{x:.2,y:.16,z:.09,arm:.12,palm:[.36,.15,.13],finger:.15,big:1,small:.55,color:'#e1682a',tip:'#f5ecdc'} },
  lobster: { form:'shrimp', large:true, night:'#cb88f8', pattern:'lobster',
    colors:['#6c3b90','#e8892f','#f4eee4'], fanColors:['#6c3b90','#e8892f'], legColors:['#e8892f','#f4eee4','#6c3b90'],
    axis:[[.42,.27,.045,.055],[.36,.272,.09,.1],[.26,.272,.128,.134],[.14,.272,.143,.148],[.02,.27,.144,.15],
      [-.08,.265,.13,.15],[-.18,.255,.115,.145],[-.28,.24,.1,.135],[-.38,.22,.085,.12],[-.47,.2,.068,.1],[-.54,.186,.05,.08]],
    abdomen:.44, fan:{x:-.58,y:.176,size:1.5,tilt:.12}, horns:true, spines:true,
    legs:{count:5,hips:[.26,.16,.06,-.02,-.09],y:.19,z:.11,reach:.32,knee:.3,width:.024,splay:.75,lift:.06,banded:true},
    whips:{x:.4,y:.3,z:.07,length:1.35,base:.045,spread:.55,up:.32},
    antennae:[{length:.32,color:'#f4c58c',up:.25,spread:.12,opacity:.85,fork:true}],
    eyes:{x:.37,y:.345,z:.07,r:.04,stalk:.02} },
  crayfish: { form:'shrimp', large:true, night:'#64dffa', pattern:'electric',
    colors:['#1663d8','#0b3f9c','#8fc6ff'], fanColors:['#1259c6','#0b3f9c'], legColors:['#1a66d4','#0e48a8'],
    axis:[[.40,.25,.006,.006],[.34,.246,.03,.03],[.27,.245,.09,.09],[.17,.25,.12,.115],[.05,.255,.13,.12],
      [-.06,.25,.115,.11],[-.16,.24,.1,.1],[-.26,.225,.088,.088],[-.35,.21,.072,.074],[-.43,.195,.055,.058],[-.48,.185,.04,.044]],
    abdomen:.48, fan:{x:-.52,y:.18,size:1.25,tilt:.12},
    legs:{count:4,hips:[.12,.04,-.04,-.11],y:.17,z:.09,reach:.24,knee:.25,width:.02,splay:.55,lift:.055},
    antennae:[{length:.95,color:'#2f6cc4',up:.25,spread:.35,opacity:.85},{length:.28,color:'#4a86d8',up:.18,spread:.15,opacity:.75}],
    eyes:{x:.3,y:.31,z:.06,r:.032,stalk:.03},
    claws:{x:.3,y:.2,z:.1,arm:.18,palm:[.27,.07,.15],finger:.18,big:1,small:1,color:'#1663d8',tip:'#0b3f9c',broad:true} },
  hermit: { form:'hermit', night:'#75eac7', pattern:'hermit',
    colors:['#c9401c','#f7efe2','#e06a2b'], legColors:['#c9401c','#f7efe2'],
    carapace:{length:.13,width:.1,dome:.06,y:.21,thick:.03,outline:'oval',x:.1},
    legs:{count:2,hips:[.12,.04],y:.17,z:.08,reach:.2,knee:.24,width:.024,splay:.75,lift:.07,dotted:true},
    antennae:[{length:.38,color:'#f08a3c',up:.35,spread:.3,opacity:.85}],
    eyes:{x:.2,y:.25,z:.04,r:.026,stalk:.11,stalkColor:'#2f6fe0'},
    claws:{x:.19,y:.16,z:.08,arm:.1,palm:[.17,.11,.11],finger:.1,big:1.18,small:.62,color:'#c9401c',tip:'#f7efe2',dotted:true} },
  kelpCrab: { form:'crab', night:'#8ce8af', pattern:'olive',
    colors:['#80703a','#5c4f27','#b3a066'], legColors:['#6c5f31','#8b7a44'],
    carapace:{length:.3,width:.23,dome:.1,y:.27,thick:.035,outline:'shield'},
    legs:{count:4,hips:[.1,.02,-.06,-.14],y:.24,z:.13,reach:.64,knee:.42,width:.017,splay:.95,lift:.08},
    eyes:{x:.25,y:.33,z:.05,r:.022,stalk:.03},
    claws:{x:.2,y:.24,z:.1,arm:.24,palm:[.16,.07,.065],finger:.1,big:1,small:1,color:'#6c5f31',tip:'#3b3219'} },
  porcelain: { form:'crab', night:'#bad9ff', pattern:'porcelain',
    colors:['#efe3c6','#8e3b25','#f8f2e4'], legColors:['#ece0c2','#8e3b25'],
    carapace:{length:.25,width:.25,dome:.045,y:.19,thick:.03,outline:'round'},
    legs:{count:3,hips:[.04,-.05,-.13],y:.16,z:.16,reach:.3,knee:.19,width:.026,splay:.85,lift:.06,dotted:true},
    antennae:[{length:.55,color:'#e9dcc0',up:.2,spread:.5,opacity:.8}],
    eyes:{x:.22,y:.22,z:.06,r:.022,stalk:.02},
    claws:{x:.2,y:.17,z:.13,arm:.16,palm:[.25,.035,.14],finger:.12,big:1,small:1,color:'#efe3c6',tip:'#8e3b25',flat:true,dotted:true},
    fans:true },
  emerald: { form:'crab', night:'#59f1bd', pattern:'emerald',
    colors:['#1e8a4f','#0f5a32','#7fd09c'], legColors:['#1e8a4f','#145f37'],
    carapace:{length:.23,width:.34,dome:.06,y:.2,thick:.035,outline:'wide'},
    legs:{count:4,hips:[.08,.0,-.08,-.15],y:.17,z:.22,reach:.32,knee:.21,width:.03,splay:.9,lift:.06},
    eyes:{x:.2,y:.25,z:.07,r:.024,stalk:.025},
    claws:{x:.19,y:.17,z:.13,arm:.1,palm:[.11,.075,.085],finger:.075,big:1,small:1,color:'#1e8a4f',tip:'#f4f6ef',spoon:true} },
  pomPom: { form:'crab', night:'#f59dd6', pattern:'mosaic',
    colors:['#7a4528','#e9d6ae','#c98a8a'], legColors:['#e9d6ae','#6e3c22'],
    carapace:{length:.19,width:.21,dome:.08,y:.17,thick:.03,outline:'square'},
    legs:{count:4,hips:[.06,-.01,-.08,-.14],y:.14,z:.15,reach:.26,knee:.17,width:.022,splay:.9,lift:.05,banded:true},
    eyes:{x:.17,y:.23,z:.05,r:.02,stalk:.02},
    claws:{x:.16,y:.15,z:.08,arm:.1,palm:[.07,.05,.05],finger:.04,big:1,small:1,color:'#e9d6ae',tip:'#6e3c22',pompom:true} },
};

const UP = new THREE.Vector3(0, 1, 0);
const KITS = new WeakMap();

// Catmull-Rom through samples of equal length; t runs from the first sample to the last.
function spline(samples, t) {
  const n = samples.length - 1, f = THREE.MathUtils.clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const p0 = samples[Math.max(0, i - 1)], p1 = samples[i], p2 = samples[i + 1], p3 = samples[Math.min(n, i + 2)];
  return p1.map((_, k) => {
    const a = p0[k], b = p1[k], c = p2[k], d = p3[k];
    return .5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (-a + 3 * b - 3 * c + d) * u * u * u);
  });
}

// A body drawn along its axis in the side plane: rings of an ellipse, flatter underneath, whose height
// and width follow the samples. Each vertex carries its place along the body (0 at the head, 1 at the
// tail), around it (0 on the back, 1 on the belly) and across it (-1 left, 1 right), so the markings
// follow the anatomy. Grooves mark the segments of the abdomen.
export function axisBody(samples, { rings = 36, sides = 14, belly = .74, abdomen = 1, segments = 6, groove = .07 } = {}) {
  const positions = [], coords = [], indices = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const [x, y, h0, w0] = spline(samples, t);
    const [xb, yb] = spline(samples, t - .01), [xa, ya] = spline(samples, t + .01);
    const length = Math.hypot(xa - xb, ya - yb) || 1;
    // Perpendicular to the axis in the side plane, towards the back.
    let ux = (ya - yb) / length, uy = -(xa - xb) / length;
    if (uy < 0) { ux = -ux; uy = -uy; }
    let narrowing = 1;
    if (t > abdomen) {
      const f = ((t - abdomen) / (1 - abdomen) * segments) % 1;
      narrowing = 1 - groove * (1 - THREE.MathUtils.smoothstep(f, 0, .24));
    }
    const h = Math.max(1e-4, h0) * narrowing, w = Math.max(1e-4, w0) * narrowing;
    for (let j = 0; j <= sides; j++) {
      const phi = j / sides * Math.PI * 2, c = Math.cos(phi), s = Math.sin(phi);
      const lift = c > 0 ? c * h : c * h * belly;
      positions.push(x + ux * lift, y + uy * lift, s * w);
      coords.push(t, phi <= Math.PI ? phi / Math.PI : 2 - phi / Math.PI, s);
      if (i && j) {
        const k = i * (sides + 1) + j;
        indices.push(k - sides - 2, k - 1, k - sides - 1, k - 1, k, k - sides - 1);
      }
    }
  }
  return finish(positions, coords, indices);
}

function finish(positions, coords, indices) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('crustCoord', new THREE.Float32BufferAttribute(coords, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return geometry;
}

// The outline of a crab's carapace seen from above, as a radius at each bearing (0 straight ahead).
const OUTLINES = {
  // A kelp crab's shield: a forked rostrum, a sharp spine at each front corner, narrowing behind.
  shield: (a) => {
    const c = Math.cos(a), back = Math.max(0, -c);
    const bump = (centre, width) => Math.exp(-(((Math.abs(a) - centre) / width) ** 2));
    const horn = bump(.13, .07) * .22 - bump(0, .05) * .1;
    const spine = bump(1.02, .08) * .3;
    return (1 + horn + spine) * (1 - .34 * back * back) * (1 - .12 * Math.max(0, c) ** 4);
  },
  // An emerald crab: broader than long, a straight front with small teeth along the front corners.
  wide: (a) => {
    const teeth = Math.max(0, Math.sin(Math.abs(a) * 9)) * .05 * THREE.MathUtils.smoothstep(Math.abs(a), .4, 1.2) * (1 - THREE.MathUtils.smoothstep(Math.abs(a), 1.5, 1.8));
    return (1 + teeth) * (1 - .1 * Math.max(0, Math.cos(a)) ** 6);
  },
  // A porcelain crab: a smooth round disc.
  round: () => 1,
  // A pom-pom crab: a small rounded square, a little wider at the front.
  square: (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    return 1 / Math.pow(Math.abs(c) ** 3.2 + Math.abs(s) ** 3.2, 1 / 3.2) * .9 * (1 + .06 * c);
  },
  oval: () => 1,
};

// A crab's carapace: a dome over the outline, a thin rim, and a flatter underside.
function carapaceGeometry({ length, width, dome, thick, y, outline, x = 0 }, rows = 12, sides = 48) {
  const shape = OUTLINES[outline];
  const profile = [];
  for (let i = 0; i <= rows; i++) {
    const q = i / rows;
    profile.push([q, y + thick * .5 + dome * Math.pow(1 - q * q, .7), 1]);
  }
  profile.push([1.015, y, 1]);
  for (let i = rows; i >= 0; i--) {
    const q = i / rows * .985;
    profile.push([q, y - thick * .5 - dome * .35 * Math.pow(1 - q * q, .5), 0]);
  }
  const positions = [], coords = [], indices = [];
  for (const [i, [q, py, top]] of profile.entries()) {
    for (let j = 0; j <= sides; j++) {
      const a = j / sides * Math.PI * 2 - Math.PI, r = shape(a) * q;
      positions.push(x + Math.cos(a) * length * r, py, Math.sin(a) * width * r);
      coords.push(q, Math.abs(a) / Math.PI, top);
      if (i && j) {
        const k = i * (sides + 1) + j;
        indices.push(k - sides - 2, k - sides - 1, k - 1, k - 1, k - sides - 1, k);
      }
    }
  }
  return finish(positions, coords, indices);
}

// A spiral shell grown along a logarithmic helix from the apex to the aperture. Three forms: a squat
// turban, a slender tower and a round moon shell.
export const SHELL_FORMS = {
  turban: { turns: 3.3, growth: .19, coil: .15, tube: .16, spire: .24, colors: ['#b48a58', '#6d4a2c', '#e6d1a8'] },
  tower: { turns: 5.6, growth: .075, coil: .075, tube: .085, spire: .52, colors: ['#c9b48e', '#7a5a3c', '#efe4cc'] },
  moon: { turns: 2.5, growth: .3, coil: .14, tube: .19, spire: .12, colors: ['#d8b98c', '#8b6440', '#f3e7d1'] },
};

export function shellGeometry(form, rings = 72, sides = 14) {
  const { turns, growth, coil, tube, spire } = SHELL_FORMS[form];
  const last = turns * Math.PI * 2;
  const positions = [], coords = [], indices = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings, angle = u * last, size = Math.exp(growth * (angle - last));
    const radial = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle));
    const centre = radial.clone().multiplyScalar(coil * size);
    centre.y = spire * (1 - size);
    const r = tube * size;
    for (let j = 0; j <= sides; j++) {
      const phi = j / sides * Math.PI * 2;
      positions.push(centre.x + (Math.cos(phi) * radial.x) * r, centre.y + Math.sin(phi) * r, centre.z + Math.cos(phi) * radial.z * r);
      coords.push(u, j / sides, size);
      if (i && j) {
        const k = i * (sides + 1) + j;
        indices.push(k - sides - 2, k - 1, k - sides - 1, k - 1, k, k - sides - 1);
      }
    }
  }
  const geometry = finish(positions, coords, indices);
  // The aperture faces the end of the last whorl; keep where it is so the crab can sit in it.
  geometry.userData.aperture = new THREE.Vector3(Math.cos(last) * coil, 0, Math.sin(last) * coil);
  geometry.userData.lastAngle = last;
  return geometry;
}

// A tapering tube along a curve in the side plane, for lobster antennae and walking legs' spines.
function taperedTube(points, base, tip, sides = 7, spines = 0, rings = 26) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const positions = [], coords = [], indices = [];
  const frames = curve.computeFrenetFrames(rings, false);
  for (let i = 0; i <= rings; i++) {
    const u = i / rings, centre = curve.getPointAt(u);
    const spike = spines ? Math.max(0, Math.sin(u * spines * Math.PI * 2)) ** 6 * .6 : 0;
    const r = THREE.MathUtils.lerp(base, tip, Math.sqrt(u)) * (1 + spike * (1 - u));
    for (let j = 0; j <= sides; j++) {
      const phi = j / sides * Math.PI * 2;
      const n = frames.normals[i], b = frames.binormals[i];
      positions.push(centre.x + (Math.cos(phi) * n.x + Math.sin(phi) * b.x) * r,
        centre.y + (Math.cos(phi) * n.y + Math.sin(phi) * b.y) * r, centre.z + (Math.cos(phi) * n.z + Math.sin(phi) * b.z) * r);
      coords.push(u, j / sides, 0);
      if (i && j) {
        const k = i * (sides + 1) + j;
        indices.push(k - sides - 2, k - 1, k - sides - 1, k - 1, k, k - sides - 1);
      }
    }
  }
  return finish(positions, coords, indices);
}

// Shared markings, written once: a value noise and the distance to the nearest jittered cell centre.
const MARKINGS = /* glsl */`
  float crustHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float crustNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(crustHash(i), crustHash(i + vec2(1., 0.)), f.x), mix(crustHash(i + vec2(0., 1.)), crustHash(i + vec2(1., 1.)), f.x), f.y);
  }
  vec2 crustCells(vec2 p) {
    vec2 cell = floor(p);
    float nearest = 9., second = 9.;
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 centre = c + .5 + (vec2(crustHash(c), crustHash(c + 17.31)) - .5) * .7;
      float d = length(p - centre);
      if (d < nearest) { second = nearest; nearest = d; } else if (d < second) second = d;
    }
    return vec2(nearest, second - nearest);
  }
`;

// The livery of each part: body (along the body axis), carapace (over the outline), limbs (along each
// segment), claws and fingers (in the part's own frame), the tail fan and the shell. With the textures off
// (tankTextured 0) the finest noise of a livery, the cherry's speckle, the velvet's flecks, the grain of the
// kelp and emerald crabs and the growth lines of a shell, gives way to its mean; bands, stripes and spots stay.
const PATTERNS = {
  cleaner: /* glsl */`
    float dorsal = 1. - smoothstep(.04, .07, crust.y);
    float red = smoothstep(.065, .1, crust.y) * (1. - smoothstep(.31, .37, crust.y));
    vec3 tint = mix(crustA, crustB, red);
    tint = mix(tint, crustC, dorsal);
    tint = mix(tint, crustA * .55 + crustC * .45, smoothstep(.78, .96, crust.y));
    crustGlow = dorsal + red * .35;`,
  cherry: /* glsl */`
    float blotch = crustNoise(crustLocal.xz * 31. + crustLocal.y * 9.) * .65 + mix(.5, crustNoise(crustLocal.xy * 67.), tankTextured) * .35;
    vec3 tint = mix(crustA, crustB, smoothstep(.5, .78, blotch) * crustShade);
    float saddle = crustVariant.x * (1. - smoothstep(.22, .4, crust.y)) * smoothstep(.2, .25, crust.x) * (1. - smoothstep(.38, .43, crust.x));
    tint = mix(tint, crustC, saddle);
    crustGlow = smoothstep(.5, .78, blotch) + saddle;`,
  velvet: /* glsl */`
    vec3 tint = mix(crustA, crustB, smoothstep(.55, .9, crust.x));
    tint *= 1. - .18 * mix(.1, step(.8, crustNoise(crustLocal.xz * 95. + crustLocal.y * 40.)), tankTextured);
    float sheen = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.);
    tint += crustC * sheen * .5;
    crustGlow = sheen + .2;`,
  pistol: /* glsl */`
    float bands = smoothstep(.36, .46, abs(fract(crust.x * 6.5 + .12 + crust.y * .25) - .5) * 2.);
    vec3 tint = mix(crustA, crustB, bands);
    tint = mix(tint, crustB, smoothstep(.82, .96, crust.y));
    crustGlow = bands;`,
  lobster: /* glsl */`
    float segment = fract(max(0., crust.x - .44) / .56 * 6.);
    float rim = step(.44, crust.x) * (1. - smoothstep(.0, .16, segment));
    vec3 tint = mix(crustA, crustB, rim + (1. - step(.44, crust.x)) * smoothstep(.62, .8, crustNoise(crustLocal.xz * 17.)) * .8);
    vec2 dots = crustCells(crustLocal.xz * 15. + crustLocal.y * 3.);
    float spot = 1. - smoothstep(.09, .15, dots.x);
    tint = mix(tint, crustC, spot * (1. - smoothstep(.7, .9, crust.y)));
    crustGlow = spot + rim * .6;`,
  electric: /* glsl */`
    vec3 tint = mix(crustA, crustB, (1. - crust.y) * .45);
    float sheen = pow(1. - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.);
    tint += crustC * sheen * .45;
    crustGlow = sheen + .3;`,
  hermit: /* glsl */`
    vec2 dots = crustCells(crustLocal.xz * 24. + crustLocal.y * 6.);
    float spot = 1. - smoothstep(.1, .17, dots.x);
    vec3 tint = mix(crustA, crustB, spot);
    crustGlow = spot;`,
  olive: /* glsl */`
    float mottle = crustNoise(crustLocal.xz * 14.) * .7 + mix(.5, crustNoise(crustLocal.xz * 41.), tankTextured) * .3;
    vec3 tint = mix(crustA, crustB, smoothstep(.45, .8, mottle) * .7);
    tint = mix(tint, crustC, (1. - crust.z) * .55);
    crustGlow = (1. - crust.x) * .5 + smoothstep(.65, .9, mottle) * .4;`,
  porcelain: /* glsl */`
    vec2 dots = crustCells(crustLocal.xz * 17.);
    float spot = (1. - smoothstep(.12 + crustHash(floor(crustLocal.xz * 17.)) * .1, .2 + crustHash(floor(crustLocal.xz * 17.)) * .1, dots.x)) * crust.z;
    vec3 tint = mix(crustA, crustB, spot);
    tint = mix(tint, crustC, (1. - crust.z) * .6);
    crustGlow = 1. - spot;`,
  emerald: /* glsl */`
    float grain = mix(.6, crustNoise(crustLocal.xz * 46.), tankTextured);
    vec3 tint = mix(crustA, crustB, smoothstep(.55, .9, grain) * .5 + smoothstep(.75, 1., crust.x) * .35);
    tint = mix(tint, crustC, (1. - crust.z) * .5);
    crustGlow = smoothstep(.6, .9, grain) + .2;`,
  mosaic: /* glsl */`
    vec2 cells = crustCells(crustLocal.xz * 19. + crustNoise(crustLocal.xz * 9.) * 1.2);
    float edge = 1. - smoothstep(.05, .12, cells.y);
    float pink = step(.55, crustHash(floor(crustLocal.xz * 19.)));
    vec3 tint = mix(crustA, crustC, pink * .7);
    tint = mix(tint, crustB, max(edge, (1. - crust.z) * .8));
    crustGlow = edge;`,
  // Parts: legs and claws, banded, dotted or plain, and the fingers' tips.
  bands: /* glsl */`
    float band = step(.5, fract(crustLocal.y * 2.6 + .3));
    vec3 tint = mix(crustA, crustB, band);
    if (crustVariant.y > .5) tint = mix(tint, crustC, step(.82, fract(crustLocal.y * 2.6 + .3)));
    crustGlow = band;`,
  dots: /* glsl */`
    vec2 dots = crustCells(vec2(atan(crustLocal.z, crustLocal.x) * 1.6, crustLocal.y * 5.));
    float spot = 1. - smoothstep(.12, .2, dots.x);
    vec3 tint = mix(crustA, crustB, spot);
    crustGlow = spot;`,
  plain: /* glsl */`
    vec3 tint = mix(crustA, crustB, smoothstep(-.4, .5, crustLocal.y) * .3);
    crustGlow = .35;`,
  tip: /* glsl */`
    vec3 tint = mix(crustA, crustB, smoothstep(-.2, .45, crustLocal.x));
    crustGlow = smoothstep(.1, .5, crustLocal.x);`,
  fan: /* glsl */`
    vec2 dots = crustCells(crustLocal.xz * 9.);
    float spot = (1. - smoothstep(.12, .2, dots.x)) * crustVariant.z;
    vec3 tint = mix(crustA, crustB, max(spot, smoothstep(.55, .95, length(crustLocal.xz)) * (1. - crustVariant.z) * .6));
    crustGlow = spot + .3;`,
  shell: /* glsl */`
    float lines = .5 + .5 * tankTextured * sin(crust.x * 420.);
    float cords = smoothstep(.55, .95, sin(crust.y * 6.2831 * 7.) * .5 + .5);
    float flames = smoothstep(.45, .7, crustNoise(vec2(crust.x * 60., crust.y * 5.)));
    vec3 tint = mix(crustA, crustB, flames * .75);
    tint = mix(tint, crustC, cords * .35 + (1. - crust.z) * .25);
    tint *= .9 + .1 * lines;
    crustGlow = cords;`,
};

// The materials of one tank, built once per species and part.
function kitFor(parts, resources, uniforms) {
  if (!KITS.has(parts)) KITS.set(parts, { materials: new Map(), geometries: new Map(), resources, uniforms, parts, detail: parts.detail ?? faunaDetail() });
  return KITS.get(parts);
}

function geometryFrom(kit, key, build) {
  if (!kit.geometries.has(key)) kit.geometries.set(key, kit.resources.keep(build()));
  return kit.geometries.get(key);
}

export function crustaceanSkin(kit, key, pattern, colors, { night = '#ffffff', variant = [0, 0, 0], roughness = .52, body = false, finish = 'skin', glow = .55 } = {}) {
  if (kit.materials.has(key)) return kit.materials.get(key);
  const { resources, uniforms } = kit;
  const material = waterLit(resources, uniforms, { color: '#ffffff', roughness }, { grain: 'organic', fauna: true });
  material.userData.habitatFinish = finish;
  const underWater = material.onBeforeCompile;
  const [a, b, c = b] = colors.map((value) => new THREE.Color(value));
  material.customProgramCacheKey = () => `aquarium-crustacean-${pattern}-${body}`;
  material.onBeforeCompile = (shader) => {
    underWater(shader);
    Object.assign(shader.uniforms, { crustA: { value: a }, crustB: { value: b }, crustC: { value: c },
      crustVariant: { value: new THREE.Vector3(...variant) }, crustNight: { value: new THREE.Color(night) }, crustGlowScale: { value: glow } });
    shader.vertexShader = `${body ? 'attribute vec3 crustCoord;' : ''}\nvarying vec3 crustVary; varying vec3 crustLocal;\n` +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        crustVary = ${body ? 'crustCoord' : 'vec3(0.)'};
        crustLocal = position;`);
    shader.fragmentShader = `varying vec3 crustVary; varying vec3 crustLocal;
      uniform vec3 crustA; uniform vec3 crustB; uniform vec3 crustC; uniform vec3 crustVariant;
      uniform vec3 crustNight; uniform float crustGlowScale;
      ${MARKINGS}\n` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */`
        #include <color_fragment>
        vec3 crust = crustVary;
        float crustShade = 1.;
        float crustGlow = 0.;
        ${PATTERNS[pattern]}
        diffuseColor.rgb *= tint;
      `);
    addFaunaEmission(shader, uniforms, 'totalEmissiveRadiance += faunaNight * crustNight * crustGlow * crustGlowScale;');
  };
  kit.materials.set(key, material);
  return material;
}

// One whole animal, built into `parent`, with the function that poses it every frame.
export function crustacean(parent, parts, resources, uniforms, id) {
  const spec = CRUSTACEANS[id];
  const kit = kitFor(parts, resources, uniforms);
  const random = parts.random;
  const variant = Math.floor(random() * (spec.variants ?? 1));
  // Cherry shrimp females are a deeper red and show the yellow saddle of their eggs.
  const female = id === 'cherry' && variant > 0;
  const colors = female ? ['#8f0a14', spec.colors[1], spec.colors[2]] : spec.colors;
  const skin = (part, pattern, palette, options = {}) => crustaceanSkin(kit, `${id}/${part}/${female}`, pattern, palette,
    { night: spec.night, ...options });
  const torso = new THREE.Group();
  parent.add(torso);
  const rig = { torso, claws: [], whips: [], fans: [], extras: [], spec, id };
  if (spec.form === 'shrimp') buildShrimp(rig, kit, skin, colors, female);
  else buildCrab(rig, kit, skin, colors, random);
  buildEyes(rig, kit, skin);
  buildAntennae(rig, kit);
  buildClaws(rig, kit, skin, random);
  const legs = buildLegs(parent, rig, kit, skin);
  // The habits reach the body and the hermit crab's shell through the animal's node.
  parent.userData.torso = torso;
  parent.userData.species = id;
  if (rig.shell) parent.userData.shell = rig.shell;
  return poseFor(rig, legs);
}

// An empty shell for the sand, of the same make as the ones hermit crabs carry.
export function looseShell(parts, resources, uniforms, form, size) {
  return hermitShell(kitFor(parts, resources, uniforms), form, size);
}

function buildShrimp(rig, kit, skin, colors, female) {
  const { spec, torso, id } = rig;
  const { detail } = kit;
  const body = geometryFrom(kit, `body/${id}`, () => axisBody(spec.axis, { abdomen: spec.abdomen, groove: spec.pattern === 'lobster' ? .1 : .07,
    rings: faunaRings(detail, 36, 18), sides: faunaRings(detail, 14, 8) }));
  rig.body = placeMesh(torso, body, skin('body', spec.pattern, colors, { body: true, variant: [female ? 1 : 0, 0, 0],
    roughness: spec.pattern === 'electric' ? .26 : spec.pattern === 'velvet' ? .7 : .45 }), 0, 0, 0);
  // The tail fan: the telson and two uropods a side, hinged where the abdomen ends.
  const { x, y, size, tilt } = spec.fan;
  const fan = new THREE.Group();
  fan.position.set(x + .03, y, 0);
  fan.rotation.z = tilt;
  torso.add(fan);
  const lobe = geometryFrom(kit, 'fan-lobe', () => new THREE.SphereGeometry(1, faunaRings(detail, 12, 7), faunaRings(detail, 8, 5)));
  const spotted = id === 'cleaner' ? 1 : 0;
  placeInstances(fan, lobe, skin('fan', 'fan', spec.fanColors, { variant: [0, 0, spotted] }), [
    { position: [-.06 * size, 0, 0], scale: [.085 * size, .012, .035 * size] },
    ...[-1, 1].flatMap((side) => [
      { position: [-.055 * size, 0, side * .045 * size], scale: [.08 * size, .011, .03 * size], rotation: [0, side * .32, 0] },
      { position: [-.05 * size, 0, side * .075 * size], scale: [.07 * size, .01, .028 * size], rotation: [0, side * .62, 0] },
    ]),
  ]);
  rig.fan = fan;
  rig.fanTilt = tilt;
  if (spec.horns) for (const side of [-1, 1]) {
    const horn = placeMesh(torso, kit.parts.tip, skin('horn', 'plain', [spec.colors[1], spec.colors[2]]), .4, .33, side * .06, .03, .12, .03);
    horn.rotation.z = -1.15;
    horn.rotation.x = side * -.25;
  }
  if (spec.spines) {
    // Three rows of spines down the carapace: three to a row at Eco, six at Balanced, eight at High.
    const spines = [], perRow = detail.quality === 'eco' ? 3 : detail.quality === 'high' ? 8 : 6;
    for (let i = 0; i < perRow * 3; i++) {
      const along = .06 + i % perRow * .25 / (perRow - 1), row = Math.floor(i / perRow) - 1;
      const [px, py, h, w] = spline(spec.axis, along);
      spines.push({ position: [px, py + h * (row ? .8 : .98), row * w * .55], scale: [.016, .05, .016], rotation: [row * -.5, 0, -.5] });
    }
    placeInstances(torso, kit.parts.tip, skin('spine', 'plain', [spec.colors[1], spec.colors[2]]), spines);
  }
  if (spec.whips) {
    // The lobster's great antennae: thick, ringed with spines, sweeping forward and out.
    const { x: wx, y: wy, z: wz, length, base, spread, up } = spec.whips;
    const geometry = geometryFrom(kit, `whip/${id}`, () => taperedTube([[0, 0, 0], [length * .3, length * up * .45, 0],
      [length * .62, length * up * .62, 0], [length, length * up * .35, 0]], base, base * .12, faunaRings(detail, 7, 5), 14, faunaRings(detail, 26, 16)));
    for (const side of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(wx, wy, side * wz);
      group.rotation.y = -side * spread;
      torso.add(group);
      placeMesh(group, geometry, skin('whip', 'bands', [spec.colors[1], spec.colors[0], spec.colors[2]], { variant: [0, 1, 0] }), 0, 0, 0);
      rig.whips.push({ group, side, spread });
    }
  }
}

function buildCrab(rig, kit, skin, colors, random) {
  const { spec, torso, id } = rig;
  const { detail } = kit;
  const geometry = geometryFrom(kit, `carapace/${id}`, () => carapaceGeometry(spec.carapace, faunaRings(detail, 12, 7), faunaRings(detail, 48, 30)));
  rig.body = placeMesh(torso, geometry, skin('carapace', spec.pattern, colors, { body: true,
    roughness: id === 'kelpCrab' ? .28 : id === 'emerald' ? .3 : .5 }), 0, 0, 0);
  if (spec.form === 'hermit') {
    // The hermit's own shell, one of three forms, carried over the soft abdomen.
    const form = Object.keys(SHELL_FORMS)[Math.floor(random() * 3)];
    rig.shell = hermitShell(kit, form, .95 + random() * .12);
    rig.shell.position.set(-.13, .2, 0);
    rig.shell.userData.carried = rig.shell.position.clone();
    torso.add(rig.shell);
  }
  if (spec.fans) {
    // A porcelain crab's feathery mouthparts, swept through the water to catch plankton.
    const ray = geometryFrom(kit, 'fan-ray', () => new THREE.CylinderGeometry(.5, 1, 1, 4));
    const count = faunaCount(detail, 9, 6);
    for (const side of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(spec.carapace.length * .82, spec.carapace.y - .01, side * .035);
      torso.add(group);
      const rays = [];
      for (let i = 0; i < count; i++) {
        const a = (i / (count - 1) - .5) * 1.5;
        const direction = new THREE.Vector3(Math.cos(a) * .6, .8, side * Math.sin(a) * .5 + side * .2).normalize();
        rays.push({ position: direction.clone().multiplyScalar(.07).toArray(), scale: [.007, .14, .007],
          quaternion: new THREE.Quaternion().setFromUnitVectors(UP, direction), color: i % 2 ? '#f6efe0' : '#e6d4b6' });
      }
      placeInstances(group, ray, skin('fan-ray', 'plain', ['#ffffff', '#d8c6a6']), rays);
      rig.fans.push({ group, side });
    }
  }
}

// The hermit crab's shell as a group, aperture at its origin facing forward and down.
export function hermitShell(kit, form, size = 1) {
  const { detail } = kit;
  const geometry = geometryFrom(kit, `shell/${form}`, () => shellGeometry(form, faunaRings(detail, 72, 40), faunaRings(detail, 14, 8)));
  const { colors } = SHELL_FORMS[form];
  const material = crustaceanSkin(kit, `shell/${form}`, 'shell', colors, { body: true, night: '#9fe9ff', finish: 'shell', roughness: .42, glow: .4 });
  const group = new THREE.Group();
  const mesh = placeMesh(group, geometry, material, 0, 0, 0);
  // Turn the shell so the aperture opens forward and the spire leans back over the crab.
  const { aperture, lastAngle } = geometry.userData;
  mesh.position.copy(aperture).multiplyScalar(-1);
  const pivot = new THREE.Group();
  pivot.add(mesh);
  pivot.rotation.y = lastAngle + Math.PI * .5;
  const tilt = new THREE.Group();
  tilt.add(pivot);
  tilt.rotation.z = 1.05;
  group.add(tilt);
  group.scale.setScalar(size);
  group.userData.form = form;
  group.userData.size = size;
  return group;
}

function buildEyes(rig, kit, skin) {
  const { spec, torso } = rig;
  const { x, y, z, r, stalk, hidden, stalkColor } = spec.eyes;
  const eye = kit.parts.eyes;
  for (const side of [-1, 1]) {
    if (stalk > 0) {
      const holder = placeMesh(torso, kit.parts.limb, skin('stalk', 'plain', [stalkColor ?? spec.colors[0], stalkColor ?? spec.colors[0]]),
        x - stalk * .25, y - stalk * .45, side * z * .8, r * .45, stalk, r * .45);
      holder.rotation.z = -.5;
      holder.rotation.x = side * -.35;
    }
    // A pistol shrimp's eyes lie under the hood of its carapace; only a dark shadow shows through.
    placeMesh(torso, kit.parts.hull, eye, x, y, side * z, r * (hidden ? .7 : 1), r * (hidden ? .55 : 1), r * (hidden ? .7 : 1));
  }
}

function buildAntennae(rig, kit) {
  const { spec, torso, id } = rig;
  if (!spec.antennae) return;
  const front = spec.form === 'shrimp' ? spec.axis[0] : [spec.eyes.x + .02, spec.eyes.y - .02];
  for (const [index, { length, color, up, spread, opacity, fork }] of spec.antennae.entries()) {
    for (const side of [-1, 1]) {
      const group = new THREE.Group();
      group.position.set(Math.min(front[0] - .02, spec.eyes.x + .05), spec.eyes.y - .03 - index * .02, side * (.025 + index * .015));
      torso.add(group);
      const material = kit.parts.strand(color, spec.night, opacity);
      const line = geometryFrom(kit, `antenna/${id}/${index}/${side}`, () => new THREE.BufferGeometry().setFromPoints(
        new THREE.CatmullRomCurve3([[0, 0, 0], [length * .3, length * up * .7, side * length * spread * .3],
          [length * .62, length * up, side * length * spread * .7], [length, length * up * .7, side * length * spread]]
          .map((p) => new THREE.Vector3(...p))).getPoints(faunaRings(kit.detail, 16, 8))));
      group.add(new THREE.Line(line, material));
      if (fork) {
        const branch = geometryFrom(kit, `antenna-fork/${id}/${index}/${side}`, () => new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(length * .35, length * up * .5, 0), new THREE.Vector3(length * .8, length * up * 1.3, side * length * .15)]));
        group.add(new THREE.Line(branch, material));
      }
      rig.whips.push({ group, side, spread: 0, thin: true, index });
    }
  }
}

function buildClaws(rig, kit, skin, random) {
  const { spec, torso, id } = rig;
  const claws = spec.claws;
  const pick = spec.chelipeds;
  if (pick) {
    // Small picking claws under the head, which a shrimp works to its mouth as it grazes.
    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(pick.x, pick.y, side * .03);
      torso.add(arm);
      const segment = placeMesh(arm, kit.parts.limb, skin('pick', 'plain', [pick.color, pick.color]), pick.length * .5, 0, 0, .008, pick.length, .008);
      segment.rotation.z = -Math.PI / 2;
      placeMesh(arm, kit.parts.hull, skin('pick', 'plain', [pick.color, pick.color]), pick.length, 0, 0, .02, .012, .012);
      rig.claws.push({ arm, side, scale: 1, picker: true });
    }
  }
  if (!claws) return;
  const clawSkin = skin('claw', claws.dotted ? 'dots' : 'plain', [claws.color, claws.dotted ? '#f7efe2' : claws.tip]);
  const tipSkin = skin('finger', 'tip', [claws.color, claws.tip]);
  for (const side of [-1, 1]) {
    // The right claw (+z) is the larger one where the two differ: a pistol shrimp's snapper, a hermit's.
    const scale = side > 0 ? claws.big : claws.small;
    const arm = new THREE.Group();
    arm.position.set(claws.x, claws.y, side * claws.z);
    arm.scale.setScalar(scale);
    torso.add(arm);
    const [l, h, w] = claws.palm;
    const reach = claws.arm;
    const upper = placeMesh(arm, kit.parts.limb, clawSkin, reach * .45, 0, side * reach * .2, .028, reach, .028);
    upper.rotation.z = -Math.PI / 2;
    upper.rotation.y = side * .4;
    const palmX = reach * .8 + l * .45;
    placeMesh(arm, kit.parts.hull, clawSkin, palmX, 0, side * reach * .22, l * .5, h * .5, w * .5);
    const finger = claws.finger;
    const fixed = placeMesh(arm, kit.parts.hull, tipSkin, palmX + l * .45 + finger * .4, -h * .12, side * reach * .22,
      finger * .55, claws.spoon ? h * .38 : h * .22, claws.spoon ? w * .4 : w * .22);
    fixed.rotation.z = -.08;
    const hinge = new THREE.Group();
    hinge.position.set(palmX + l * .38, h * .2, side * reach * .22);
    arm.add(hinge);
    placeMesh(hinge, kit.parts.hull, tipSkin, finger * .5, 0, 0, finger * .55, claws.spoon ? h * .32 : h * .2, claws.spoon ? w * .36 : w * .2);
    if (claws.pompom) {
      // A pom-pom crab holds a tiny anemone in each claw, its tentacles in a golden-angle spiral.
      const tentacles = [], count = faunaCount(kit.detail, 26, 16), dice = faunaDice(random, 26);
      for (let i = 0; i < count; i++) {
        const phi = i * 2.39996, v = 1 - (i + .5) / count * 2, ring = Math.sqrt(1 - v * v);
        const direction = new THREE.Vector3(Math.cos(phi) * ring, v, Math.sin(phi) * ring);
        tentacles.push({ position: direction.clone().multiplyScalar(.035).toArray(), scale: [.012, .07 + dice(i)[0] * .025, .012],
          quaternion: new THREE.Quaternion().setFromUnitVectors(UP, direction), color: i % 3 ? '#f0b6c8' : '#fbe6ee' });
      }
      const ball = new THREE.Group();
      ball.position.set(palmX + l * .6 + .05, .03, side * reach * .22);
      arm.add(ball);
      placeInstances(ball, kit.parts.tip, crustaceanSkin(kit, 'pompom', 'plain', ['#ffffff', '#e7a0b8'], { night: '#ff9fd8', glow: 1 }), tentacles);
      rig.extras.push(ball);
      rig.pompoms ??= [];
      rig.pompoms.push(ball);
    }
    rig.claws.push({ arm, side, scale, hinge, big: side > 0 && claws.big > claws.small * 1.5 });
  }
  if (id === 'pistol') rig.snapper = rig.claws.find((claw) => claw.big);
}

function buildLegs(parent, rig, kit, skin) {
  const { spec } = rig;
  const legs = spec.legs;
  const pattern = legs.banded ? 'bands' : legs.dotted ? 'dots' : 'plain';
  const material = skin('leg', pattern, spec.legColors, { variant: [0, spec.legColors.length > 2 ? 1 : 0, 0] });
  // Three segments to a leg, two at Eco, where the ankle is left out.
  const segments = kit.detail.legSegments;
  const mesh = new THREE.InstancedMesh(kit.parts.limb, material, legs.count * 2 * segments);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  parent.add(mesh);
  return { mesh, segments, ...legs };
}

const hip = new THREE.Vector3(), knee = new THREE.Vector3(), ankle = new THREE.Vector3(), toe = new THREE.Vector3();
const stretch = new THREE.Vector3(), dummy = new THREE.Object3D();

function poseFor(rig, legs) {
  const { torso, spec, claws, whips, fans, fan, id } = rig;
  const ease = poseEaser();
  const shrimp = spec.form === 'shrimp';
  function write(index, from, to, width) {
    stretch.subVectors(to, from);
    dummy.position.copy(from).lerp(to, .5);
    dummy.scale.set(width, Math.max(1e-4, stretch.length()), width);
    dummy.quaternion.setFromUnitVectors(UP, stretch.normalize());
    dummy.updateMatrix();
    legs.mesh.setMatrixAt(index, dummy.matrix);
  }
  // Rhythms whose pace changes (the gait by night or while digging, the fans while filtering) advance
  // their own phase, so a change of pace never makes a leg or a fan jump.
  let last, gait = 0, beating = 0;
  return (t, day, biting, mode, speed = 0, _alarm = false, gesture = null) => {
    ease.frame(t);
    const dt = last === undefined ? 0 : THREE.MathUtils.clamp(t - last, 0, .25);
    last = t;
    // Each attitude fades in and out, so a crustacean that starts displaying or backing off does not snap.
    const retreat = ease.to('retreat', mode === 'retreat' || mode === 'shelter' || mode === 'shell-change' ? 1 : 0, 9);
    const display = ease.to('display', mode === 'display' ? 1 : 0, 8);
    const tending = ease.to('tending', mode === 'clean' || mode === 'approach' || mode === 'inspect' || mode === 'ride' ? 1 : 0, 7);
    const bite = ease.to('bite', biting ? 1 : 0, 10);
    const filter = ease.to('filter', mode === 'filter' || (id === 'porcelain' && (mode === 'rest' || mode === 'perch')) ? 1 : 0, 4);
    const dig = ease.to('dig', mode === 'dig' ? 1 : 0, 6);
    const den = ease.to('den', mode === 'den' ? 1 : 0, 3);
    // The stride follows the pace smoothly, even when a habit stops or starts the animal at once.
    const stride = .14 + ease.to('stride', speed, 8) * .86;
    torso.rotation.y = .045 * Math.sin(t * 1.8);
    torso.rotation.z = .02 * Math.sin(t * 2.1) + (.1 + .1 * Math.sin(t * 6.2)) * retreat * (shrimp ? 1 : .6) - .16 * dig;
    torso.position.y = .006 * Math.sin(t * 2.6) - .03 * dig;
    if (fan) fan.rotation.z = rig.fanTilt + .1 * speed * Math.sin(t * 5.5) + .5 * Math.sin(t * 11) * retreat;
    gait += dt * (3.1 + (1 - day) * 2 + dig * 4);
    beating += dt * (2 + 5 * filter);
    const n = legs.count;
    for (let i = 0; i < n * 2; i++) {
      const leg = i % n, side = i < n ? -1 : 1;
      const step = gait + .67 * bite + leg * 1.24 + (side > 0 ? Math.PI : 0);
      const splay = legs.splay * (n > 1 ? 1 - 2 * leg / (n - 1) : 0);
      const dx = Math.sin(splay), dz = Math.cos(splay);
      hip.set(legs.hips[leg], legs.y + torso.position.y, side * legs.z);
      const swing = Math.sin(step) * .11 * stride * (1 + dig), rise = Math.max(0, Math.cos(step)) * legs.lift * stride * (1 + dig);
      toe.set(hip.x + dx * legs.reach + swing, .028 + rise, side * (legs.z + dz * legs.reach));
      knee.set(hip.x + dx * legs.reach * .42 + swing * .4, legs.knee + rise * .4, side * (legs.z + dz * legs.reach * .42));
      write(i * legs.segments, hip, knee, legs.width);
      if (legs.segments < 3) {
        write(i * 2 + 1, knee, toe, legs.width * .74);
        continue;
      }
      ankle.copy(knee).lerp(toe, .62);
      ankle.y += (legs.knee - .03) * .12;
      write(i * 3 + 1, knee, ankle, legs.width * .86);
      write(i * 3 + 2, ankle, toe, legs.width * .6);
    }
    legs.mesh.instanceMatrix.needsUpdate = true;
    const snap = gesture?.kind === 'snap' ? gesture.age : -1;
    for (const [i, claw] of claws.entries()) {
      const { arm, side, hinge } = claw;
      if (claw.picker) {
        // Grazing shrimps pick at the ground and carry each morsel to the mouth, the two claws in turn.
        const pick = Math.sin(t * 9 + i * Math.PI);
        arm.rotation.z = -.55 + .35 * bite * pick + .15 * tending * Math.sin(t * 4 + i);
        arm.rotation.y = side * (.15 + .1 * bite * Math.cos(t * 9 + i * Math.PI));
        continue;
      }
      arm.rotation.y = .2 * Math.sin(t * 1.75 + i) * (1 - display) + .25 * side * -display;
      let raise = .06 * Math.sin(t * 2.9 + i);
      raise += (.3 + .14 * Math.sin(t * 5 + i) - raise) * retreat;
      raise += (.22 + .25 * Math.sin(t * 8.7 + i) - raise) * bite;
      raise += (.85 + .18 * Math.sin(t * 5 + i) - raise) * display;
      raise += (-.12 + .2 * Math.sin(t * 7 + i) - raise) * dig;
      arm.rotation.z = raise;
      // Pom-pom crabs shake their anemones at anything that comes close.
      if (rig.pompoms) arm.rotation.x = side * display * .35 * Math.sin(t * 14 + i * 1.7);
      if (!hinge) continue;
      let open = .12 + .1 * Math.sin(t * 2.3 + i) + .35 * display + .3 * bite * Math.max(0, Math.sin(t * 8.7 + i));
      if (claw.big && snap >= 0) {
        // The snapper cocks wide open, then shuts in under a tenth of a second and eases back after.
        open = snap < .45 ? THREE.MathUtils.lerp(open, 1.25, THREE.MathUtils.smoothstep(snap, 0, .3))
          : snap < .54 ? 1.25 * (1 - (snap - .45) / .09) : open * THREE.MathUtils.smoothstep(snap, .54, .8);
      }
      hinge.rotation.z = open;
    }
    for (const whip of whips) {
      // Antennae sweep as the animal feels its way; the lobster waves its great antennae from its den
      // and, out foraging, more widely by night.
      const wave = whip.thin ? .2 + .15 * tending : .12 + .3 * den + .2 * display + .14 * (1 - day);
      whip.group.rotation.y = -whip.side * whip.spread + wave * Math.sin(t * (whip.thin ? 2.1 : 1.3) + whip.side * 1.9 + (whip.index ?? 0));
      whip.group.rotation.z = (whip.thin ? .12 : .08) * Math.cos(t * 1.7 + whip.side) + .2 * tending - .12 * retreat * (1 - tending);
    }
    for (const { group, side } of fans) {
      // The fans sweep out and curl back in, faster while the crab sits filtering.
      const beat = Math.sin(beating + (side > 0 ? 0 : Math.PI));
      group.rotation.z = -.2 - .7 * filter * (.5 + .5 * beat);
      group.rotation.x = side * (.2 + .3 * filter * beat);
      group.scale.setScalar(.55 + .45 * (.3 + .7 * filter) * (.6 + .4 * Math.abs(beat)));
    }
    if (rig.pompoms) for (const [i, ball] of rig.pompoms.entries()) ball.scale.setScalar(1 + .12 * display * Math.sin(t * 14 + i));
  };
}

// The few shared pieces a crustacean needs when it is built on its own, outside a tank.
function specimenParts(resources, uniforms, random, quality) {
  const strands = new Map(), detail = faunaDetail(quality);
  return {
    hull: resources.keep(new THREE.SphereGeometry(1, ...detail.sphere)),
    limb: resources.keep(new THREE.CylinderGeometry(.77, 1, 1, detail.limb)),
    tip: resources.keep(new THREE.ConeGeometry(1, 1, detail.tip)),
    eyes: waterLit(resources, uniforms, { color: '#141d21', roughness: .22 }, { grain: 'organic', fauna: true }),
    strand(color, _night, opacity = 1) {
      const key = `${color}/${opacity}`;
      if (!strands.has(key)) strands.set(key, resources.keep(new THREE.LineBasicMaterial({ color, opacity, transparent: opacity < 1 })));
      return strands.get(key);
    },
    random,
    detail,
  };
}

// One animal on its own, for portraits, side-by-side checks and tests of its shape outside the tank.
export function crustaceanSpecimen(resources, uniforms, id, random = () => .5, quality = 'balanced') {
  if (!CRUSTACEANS[id]) return null;
  const node = new THREE.Group();
  const pose = crustacean(node, specimenParts(resources, uniforms, random, quality), resources, uniforms, id);
  pose(0, 1, false, 'rest', 0);
  return { node, pose };
}
