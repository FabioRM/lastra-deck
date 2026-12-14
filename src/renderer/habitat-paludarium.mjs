import * as THREE from '../../node_modules/three/build/three.module.js';
import { plantModel } from './habitat-forms.mjs';
import { seededRandom } from './aquarium-materials.mjs';
import { fallingWater } from './paludarium-water.mjs';

const TAU = Math.PI * 2;
const { smoothstep, lerp } = THREE.MathUtils;

export function paludariumChannel(x) {
  return -.3 + .82 * Math.sin(x * .21) + .36 * Math.sin(x * .53 + .7);
}

// Cross section through the front glass, the planted bed and the single emergent bank.
// Navigation, saved decorations and the rendered substrate all sample this surface.
export function paludariumFloor(x, z) {
  const inland = paludariumChannel(x) - z;
  const relief = .19 * Math.sin(x * .57 + z * .49) + .12 * Math.cos(x * .94 - z * .73);
  const shore = smoothstep(inland, 1.45, 4.42);
  const wall = smoothstep(inland, 7.3, 18);
  return -3.72 + .26 * Math.sin(x * .29) + 4.54 * shore + relief +
    wall * (9.5 + 2.8 * Math.sin(x * .42) + .85 * Math.cos(x * 1.3));
}

// Where the bank is open from the water up to the rear wall, as shares of the visible half width at the
// bank, and how far either side of each opening the two rows of stones nearest the water keep clear.
export const FORDS = [-.72, -.30, .48];
const FORD_HALF_WIDTH = 2.4, FORD_SHIFT = 1.6;

// Where a stone of the two rows nearest the water stands clear of the openings, and the share of its
// size that fits there. A stone reaching a little way into an opening is pushed aside to its edge, as a
// boulder rolled out of the way, so it keeps its size and the ledge on its top an animal comes down from;
// one further in is made smaller, and one too small to stand is left out. Its outline is the ellipse
// around the stone turned to its yaw, a little wider for the roll that leans it.
function fordFit(x, w, h, yaw, fords) {
  const reach = Math.hypot(1.32 * w * Math.cos(yaw), .78 * w * Math.sin(yaw)) + .18 * h;
  let at = x;
  for (const f of fords) {
    const need = FORD_HALF_WIDTH + reach - Math.abs(at - f);
    if (need > 0 && need <= FORD_SHIFT) at += Math.sign(at - f || 1) * need;
  }
  let fit = 1;
  for (const f of fords) fit = Math.min(fit, (Math.abs(at - f) - FORD_HALF_WIDTH) / reach);
  return { x: at, fit };
}

// A stone left out of an opening still draws its numbers through this, placing nothing.
const unplaced = { at() {}, piece() {}, line() {}, bend() {} };

const greens = ['#659631', '#3e802c', '#568e30', '#82a83b', '#396d30'];
const wetStone = ['#303936', '#40453b', '#353b39', '#505347'];
const moss = ['#66812e', '#81a039', '#557c29', '#92a83d'];

function epiphyte(b, random, size) {
  b.bend(.085);
  // Two bowed sprays cover different view angles; the seed controls their spacing and lean.
  b.piece('epiphyte','sprig','#e5ebd6',0,0,0,size,size,size,-.08,(random()-.5)*.8,.12*(random()-.5));
  b.piece('epiphyte','sprig','#b8cca3',size*.18,.015,-.10*size,size*.74,size*.81,size*.72,
    .08,.91+random()*.46,-.13);
}

function rosette(b, random, shape, length, count, colour) {
  b.bend(shape === 'fern' ? .13 : .09);
  for (let j = 0; j < count; j++) {
    const yaw = j * 2.39996 + random() * .28;
    const size = length * (.64 + random() * .55);
    const radial = .11 * length * Math.sqrt(j / count);
    b.piece(shape, 'leaf', colour ?? greens[j % greens.length],
      Math.sin(yaw) * radial, 0, Math.cos(yaw) * radial, size, size, size,
      .16 + .96 * j / count, yaw, (random() - .5) * .22);
  }
}

// A clump of reeds: tall narrow blades that lean out from a common root, a few of them dry at
// the tip, with the odd seed head on a bare stem.
function reeds(b, random, height) {
  b.bend(.16);
  const count = 9 + Math.floor(random() * 6);
  for (let j = 0; j < count; j++) {
    const yaw = j * 2.39996 + random() * .4, lean = .05 + random() * .22;
    const tall = height * (.62 + random() * .48), r = .05 * Math.sqrt(j);
    b.piece('blade', 'leaf', j % 4 === 3 ? '#9b8a55' : j % 2 ? '#7e9445' : '#93a650',
      Math.sin(yaw) * r, 0, Math.cos(yaw) * r, tall * .22, tall, tall * .22, lean, yaw, (random() - .5) * .16);
  }
  if (random() < .55) {
    const tall = height * (1.05 + random() * .2);
    // Keep the seed head and its support together while the surrounding blades sway.
    b.bend(0);
    b.line([0, 0, 0], [.03, tall, .02], .012, '#8a8250', 'wood', 'rod');
    b.piece('chip', 'stone', '#6b4f33', .03, tall + .09, .02, .045, .17, .045, 0, 0);
    return tall + .26;
  }
}

// A clump of broad heart-shaped leaves, an elephant ear standing in the shallows. The front stalk rises
// straight up on the viewer's side of the root to `height`, where its blade is held out level behind it and
// to one side, over the water: a leaf a frog climbing the stalk can step onto (b.pad), and seen from the
// front beside it rather than edge on behind it. The other stalks fan out to the sides and back with their
// blades at other heights, so none hangs over that one.
function broadLeaves(b, random, height) {
  b.bend(.06);
  const colours = ['#4c8a35', '#5b9a3d', '#41782f', '#6aa443'];
  b.line([0, 0, .06], [.02, height, .1], .034, '#6f8f43');
  // Pitched up a fifth of a right angle from level: the first two thirds of the blade, where a frog sits, then
  // lie about level, and its tip droops.
  const blade = 1.5 + random() * .2, aside = (random() < .5 ? -1 : 1) * (.45 + random() * .15);
  b.piece('heart', 'leaf', colours[0], .02, height, .1, blade, blade, blade, Math.PI / 2 - .2, Math.PI + aside, (random() - .5) * .12);
  // Turned by `aside` from straight back, which is a heading of a quarter turn.
  b.pad(height + .04, Math.PI / 2 + aside);
  const count = 3 + Math.floor(random() * 3);
  for (let j = 0; j < count; j++) {
    const side = j % 2 ? 1 : -1, out = .35 + random() * .45, back = -.1 - random() * .5;
    const tall = height * (.55 + random() * .3) + (j === count - 1 ? .5 : 0);
    const tip = [side * out, tall, back], neck = [side * out * .3, tall * .6, back * .4];
    b.line([0, 0, 0], neck, .03, '#6f8f43');
    b.line(neck, tip, .024, '#6f8f43');
    const size = 1.05 + random() * .45;
    b.piece('heart', 'leaf', colours[(j + 1) % 4], ...tip, size, size, size, 1.05 + random() * .35,
      Math.PI - side * (.9 + random() * .7), (random() - .5) * .25);
  }
  // A young leaf still rolled up, upright beside the stalks.
  const young = height * (.5 + random() * .25);
  b.piece('blade', 'leaf', '#8fb653', -.12, 0, -.08, young * .18, young, young * .18, .08, random() * TAU);
}

// Keep the tube topology for collision queries: the obstacle index tests pairs of
// adjacent rings, leaving the space underneath the arch open to swimmers.
function root(b, points, baseRadius, green, random, wood, perch=false) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
  const count = Math.max(12, Math.ceil(curve.getLength() * 3.2));
  const path = curve.getSpacedPoints(count), sides=24;
  const geometry=wood.resources.keep(new THREE.TubeGeometry(curve,count,1,sides,false));
  const vertices=geometry.attributes.position, p=new THREE.Vector3();
  for(let i=0;i<=count;i++) {
    const t=i/count, r=baseRadius*(1-.95*t);
    for(let j=0;j<=sides;j++) {
      const a=j*TAU/sides, index=i*(sides+1)+j;
      const flutes=1+.09*Math.sin(5*a+2.6*t)+.06*Math.sin(9*a-3*t)+.04*Math.cos(3*a+9*t);
      p.fromBufferAttribute(vertices,index).sub(path[i]).multiplyScalar(r*flutes).add(path[i]);
      vertices.setXYZ(index,p.x,p.y,p.z);
    }
  }
  geometry.computeVertexNormals();
  const mesh=new THREE.InstancedMesh(geometry,wood.material,1);
  mesh.setColorAt(0,new THREE.Color('#55422e'));
  mesh.castShadow=mesh.receiveShadow=true;
  // Tube rings already contain world coordinates. Unlike a straight rod,
  // the instance matrix alone says nothing about the upper span of the arch.
  if(perch) {
    mesh.userData.walkable='wood';
    mesh.userData.archLine=Array.from({length:9},(_,i)=>curve.getPointAt(.43+.019*i));
  }
  wood.scene.add(mesh);
  wood.obstacles.push(mesh);
  b.at(0,0,0);
  for (let i=0;i<count;i+=2) {
    const a=path[i], end=path[Math.min(count,i+2)], r=baseRadius*(1-.95*i/count);
    if (a.y > .38 && green) {
      for (let j = 0; j < Math.ceil(8 * green); j++) {
        const p = a.clone().lerp(end, random()), angle = (random()-.5)*2;
        const s = r * (.48 + random() * .43);
        b.piece('moss', 'moss', moss[(i+j)%4], p.x, p.y+r*.80*Math.cos(angle), p.z+r*.78*Math.sin(angle),
          s, s*.78, s, angle, random()*TAU);
      }
    }
  }
}

// A narrow spring spills down two ledges into the pool. The flow follows the
// geometry in world space, including when the preview camera is rotated.
function waterfall(b, wood, x, back, stone) {
  const lip=back-4.68, base=paludariumFloor(x,lip);
  const height=stone ? 3.9 : .08;
  const impact=new THREE.Vector3(x+.32,wood.uniforms.habitatWaterLevel.value,lip+2.55);
  const strength = stone ? 1 : .35;
  wood.uniforms.habitatCascade={value:new THREE.Vector2(impact.x,impact.z)};
  wood.uniforms.fallStrength={value:strength};
  b.at(x,base,lip);
  if(stone) {
    b.piece('stone','stone','#343c36',0,height*.46,0,2.1,height*.53,1.22,0,.16,-.05);
    b.piece('slate','stone','#414b3e',.16,.65,1.05,1.65,.73,.85,0,-.17);
  }
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x,base+height,lip+.23), new THREE.Vector3(x+.06,base+height*.96,lip+1.12),
    new THREE.Vector3(x+.18,base+height*.39,lip+1.56), new THREE.Vector3(x+.08,base+height*.34,lip+1.93),
    new THREE.Vector3(impact.x,impact.y-.045,impact.z)]);
  fallingWater(wood,path,strength);
}

export function plantPaludarium(b, options, models, random, width, shade, wood) {
  const stone = options.rockDensity / 100, green = options.plantDensity / 100;
  const detail = options.quality === 'eco' ? .62 : options.quality === 'high' ? 1.2 : 1;
  const xAt = (fraction,z) => fraction * width(z);
  const mixed = options.plant === 'mixed' || !models[options.plant];
  const leafy = green * Number(mixed);
  const columns = Math.max(5, Math.ceil(width(-5) / 2.3));

  // Broken strata rise from the water into a damp, shaded rear wall. Here and there (FORDS) the two
  // rows nearest the water leave the bank open from the shallows up to the wall (fordFit). Without the
  // openings the boulders covered the whole bank, so an animal on a stone found nowhere to come down and
  // a heron nowhere to wade. Every stone still draws its numbers, so the rest of the planting stands
  // where it did.
  const fords = stone ? FORDS.map(f => f * width(-5)) : [];
  const bank = { fords: fords.map(x => ({ x, half: FORD_HALF_WIDTH })), reeds: [], horsetail: [], stalks: [], pads: [] };
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < Math.ceil(columns * stone * 1.8); i++) {
      const u = (i + random() * .65) / (columns * stone * 1.8);
      const drawn = (2.36*u-1.18)*width(-5-row*3);
      const inland = 3.2 + row*3.1 + random()*.98;
      let h = .95 + random()**1.25*2.00, w = 1.35 + random()*2.42;
      const yaw = random()*TAU;
      // Both turns are drawn whether or not the scanned boulder takes the place of the stone, so what is
      // placed after it stands where it does in the headless audits, which build without that boulder.
      // The boulder also takes the stone's own outline: as long and deep, unrolled so that its flat top (at
      // about four fifths of the scan's height) lies where the stone's top is. The moss and ferns placed on it
      // then sit on rock rather than inside it, and the ledge an animal walks or waits on runs where it does
      // in the audits, within a few centimetres.
      const turn=random(), roll=.35*(random()-.5);
      const {x, fit} = row < 2 ? fordFit(drawn, w, h, yaw + turn, fords) : {x: drawn, fit: 1};
      const z = paludariumChannel(x) - inland, y = paludariumFloor(x,z);
      const into = fit < .3 ? unplaced : b;
      w *= fit; h *= Math.sqrt(fit);
      into.at(x,y,z,1,yaw);
      if (b.hasScan && i%4===2) into.piece('scan','scanned','#777963',0,-.15,0,w,.2+h*1.24,w*.76,.06,turn,0);
      else into.piece('stone','stone',wetStone[i%4],0,.01,0,w,h,w*.66,.14,turn,roll);
      if (into === b) shade(x,z,w*1.25,w*.86,.78);
      if (leafy) {
        into.at(x,y+h*.94,z,(.77+random()*.73)*fit);
        for (let j=0;j<6;j++) {
          const a=j*2.4, r=random()*.48;
          into.piece('moss','moss',moss[j%4],r*Math.cos(a),.04,r*Math.sin(a),.74,.56,.67,.05,a);
        }
        if(i%3===0) rosette(into,random,'fern',1.45,6);
        if(i%3!==1) epiphyte(into,random,1.2+random()*.9);
      }
    }
  }

  if (stone) {
    // The main arch is anchored below the surface; a fork and pendant roots frame open water.
    const span = Math.min(7.5, width(-2)*.49), base = xAt(-.16,-2);
    const at = (u,y,z) => [base+span*u,y,z];
    const drift = [at(-.52,-3.65,1.8),at(-.35,-1.92,.1),at(-.14,.28,-1.4),at(.23,1.82,-2.1),
      at(.76,2.1,-1.8),at(1.13,3.38,-2.4),at(1.48,4.76,-3.5)];
    root(b,drift,.77,leafy,random,wood,true);
    root(b,[drift[4],at(.98,1.78,-1.6),at(1.31,2.35,-1.15),at(1.44,3.03,-1.2)],.38,leafy,random,wood);
    root(b,[drift[2],at(-.43,-.65,-1),at(-.77,-1.36,-.4),at(-.97,-3.4,.42)],.50,0,random,wood);
    if(leafy) {
      // Paired lianas run between forks, sagging under their own weight.
      for(const [start,end,drop] of [[drift[3],drift[6],1.65],[drift[4],drift[6],.94],[drift[2],drift[4],1.12]]) {
        b.at(...start);
        let last=[0,0,0];
        for(let i=1;i<=13;i++) {
          const t=i/13, sag=Math.sin(Math.PI*t);
          const p=[(end[0]-start[0])*t,(end[1]-start[1])*t-sag*drop,(end[2]-start[2])*t+sag*.46];
          b.line(last,p,.036,'#566135','wood','rod');
          if(i%2) b.piece('heart','leaf',i%3?'#609244':'#8aae51',...p,.36,.51,.39,1.8,i*2.40);
          last=p;
        }
      }
      // Fine lateral roots hang from the rhizome, thinning as they enter the pool.
      b.at(base+span*.09,1.68,-1.62);
      for(let j=0;j<14;j++) {
        const x=(random()-.5)*1.32, length=.63+random()*1.63;
        const kink=[x-.12,-length*.49,.14+random()*.16], tip=[x+.11,-length,.22+random()*.31];
        b.line([x,.04,.05],kink,.018,'#807446','wood','rod');
        b.line(kink,tip,.012,'#726440','wood','rod');
      }
      b.at(base+span*.23,2.30,-1.92);
      rosette(b,random,'heart',1.64,7);
      epiphyte(b,random,2.85);
    }
    for (const sign of [-1,1]) {
      const x = xAt(sign*.87,0);
      root(b,[[x,-3.8,1],[x-sign*1.3,-1.6,-.3],[x-sign*.6,.8,-2.8],[x+sign*2.4,2.8,-4.8]],
        .63,leafy,random,wood);
    }
  }

  if(leafy) {
    for(let i=0;i<Math.ceil(columns*5*leafy);i++) {
      const x=(random()*2.36-1.18)*width(-14);
      const z=paludariumChannel(x)-12-random()*6;
      b.at(x,paludariumFloor(x,z)-.35,z,1.8+random()*1.3,(random()-.5)*1.3);
      epiphyte(b,random,1.8);
    }
  }
  if (green) {
    // Reed clumps fringe the bank at different depths: some stand in the shallows, others on the
    // wet margin above the waterline.
    // Their own sequence of draws leaves the rest of the planting where it was.
    const reed = seededRandom(((options.seed ?? 1) ^ 40213) >>> 0);
    for (let i = 0; i < Math.ceil(columns * 3.2 * green * detail); i++) {
      const x = (reed() * 2.3 - 1.15) * width(-4);
      const z = paludariumChannel(x) - 3.4 - reed() * 1.9;
      const y = paludariumFloor(x, z) - .04, yaw = reed() * TAU;
      b.at(x, y, z, 1, yaw);
      const head = reeds(b, reed, 1.15 + reed() * .85);
      // On the damp bank, an outer cane leans out over the water. Register its
      // actual foot and slope so a climber follows the stem all the way up.
      if(y+.04>wood.uniforms.habitatWaterLevel.value && y<1.1) {
        const height=1.86+.25*Math.cos(i), slope=.16+.045*Math.sin(i);
        b.at(x,y,z+.13,1);
        b.line([0,0,0],[0,height,height*slope],.031,'#819148','wood','rod');
        bank.stalks.push({x,y,z:z+.13,top:y+height,slope});
      }
      if (head) bank.reeds.push({ x: x + .03 * Math.cos(yaw) + .02 * Math.sin(yaw),
        z: z + .02 * Math.cos(yaw) - .03 * Math.sin(yaw), top: y + head });
    }
  }
  const clumps = [], water = wood.uniforms.habitatWaterLevel.value;
  const broad=options.plant==='arrowhead' || options.plant==='pickerel';
  if (leafy || broad && green>0) {
    // A clump of broad leaves stands in the shallows to one side of each opening in the bank, rooted where
    // the water is a hand deep, with its level leaf a metre and a half over the water: the emerald glass
    // frog lives on broad leaves over streams, and the reeds' narrow blades gave it none. Their own sequence
    // of draws leaves the rest of the planting where it was.
    const leaf = seededRandom(((options.seed ?? 1) ^ 52817) >>> 0);
    for (let i = 0; i < Math.ceil(FORDS.length * Math.min(1, green * 1.5)); i++) {
      const x = FORDS[i] * width(-5) + (leaf() < .5 ? -1 : 1) * (1.5 + leaf() * .7);
      let z = paludariumChannel(x) - 3.2;
      for (let inland = 3.2; inland < 4.6; inland += .05) {
        const at = paludariumChannel(x) - inland;
        if (paludariumFloor(x, at) > water - .14) break;
        z = at;
      }
      const y = paludariumFloor(x, z) - .04;
      b.at(x, y, z, 1, 0);
      broadLeaves(b, leaf, water + 1.3 + leaf() * .3 - y);
      if(broad) {
        const model=models[options.plant];
        b.at(x+.42,y,z-.32,model.size*1.35,0);
        plantModel(b,model,leaf);
      }
      clumps[i] = x;
    }
  }
  // Give selected emergent plants footholds at the water's edge as well as
  // in the rear planting. Keep their random stream independent of the bank.
  if(green>0 && (options.plant==='cattail' || options.plant==='papyrus')) {
    const cane=seededRandom(((options.seed ?? 1)^52818)>>>0), model=models[options.plant];
    for(let i=0;i<Math.ceil(FORDS.length*green);i++) {
      const x=FORDS[i]*width(-5), z=paludariumChannel(x)-3.85;
      b.at(x,paludariumFloor(x,z)-.04,z,model.size*1.55,0);
      plantModel(b,model,cane);
    }
  }
  // A dead log lies at the water's edge in the opening on the right, clear of the roots, on the side away from the clump of broad
  // leaves: its foot lies in the water a little out from the bank and it rises along the shore onto the bank,
  // a fifth of a right angle steep, the painted turtle's basking log. It is placed from the shape of the bank
  // alone, without drawing numbers, so the rest of the planting stands where it was.
  {
    const f = FORDS[2] * width(-5), side = clumps[2] === undefined ? 1 : Math.sign(f - clumps[2]), r = .38;
    const lx = f - side * .5, lz = paludariumChannel(lx) - 3.1, ly = water - .4;
    const hx = f + side * 3.1, hz = paludariumChannel(hx) - 4.25, hy = paludariumFloor(hx, hz) + r * .7;
    b.at(0, 0, 0);
    b.line([lx, ly, lz], [hx, hy, hz], r, '#4e3d2c', 'wood', 'limb');
    // A broken-off stub of a branch, and moss on the part that stays above the water.
    const at = (t) => [lerp(lx, hx, t), lerp(ly, hy, t), lerp(lz, hz, t)];
    const stub = at(.62);
    b.line([stub[0], stub[1] + r * .6, stub[2]], [stub[0] - side * .12, stub[1] + r * .6 + .38, stub[2] - .16], .07, '#4e3d2c', 'wood', 'limb');
    for (let j = 0; j < 4; j++) {
      const p = at(.74 + j * .07);
      b.piece('moss', 'moss', moss[j], p[0], p[1] + r * .82, p[2] - .05, .42, .3, .36, .05, j * 2.4);
    }
    bank.logs = [{ x0: lx, y0: ly, z0: lz, x1: hx, y1: hy, z1: hz, r }];
  }
  const springX=xAt(-.52,-4);
  waterfall(b,wood,springX,paludariumChannel(springX),stone);
  const plants = Math.ceil(green * columns * 8 * detail);
  for (let i=0;i<plants;i++) {
    const x = (random()*2.25-1.125)*width(-7);
    const back = paludariumChannel(x);
    const z = back-4.45-random()*12;
    b.at(x,paludariumFloor(x,z)-.06,z,.83+random()*1.65,random()*TAU);
    if(mixed) {
      if(i%3===0) rosette(b,random,'fern',1.42+random()*.95,6);
      else {
        b.at(x,paludariumFloor(x,z)-.08,z,1,(random()-.5)*1.78);
        epiphyte(b,random,1.75+random()*2);
      }
    } else {
      const model=models[options.plant];
      if (['whorl','pairedStem','ribbon'].includes(model.form)) {
        const bed=back+.42+random()*5.9;
        b.at(x,paludariumFloor(x,bed),bed,model.size*(.8+random()*.65),random()*TAU);
      } else if (model.form==='lily' || model.form==='lotus') {
        const surface=back+lerp(-1.6,2.0,random());
        const scale=model.size*(.74+random()*.34);
        b.at(x,.397,surface,scale,random()*TAU);
        bank.pads.push({x,z:surface,top:.397+scale*(model.form==='lily'?.043:.032)});
      }
      plantModel(b,model,random);
    }
  }

  // Water horsetail also grows from the submerged shelf. Leave a passage between
  // the two rows of stems and give the shoal the actual centre of each gap.
  if(options.plant==='horsetail' && green>0) {
    const count=Math.ceil(green*4);
    for(let i=0;i<count;i++) {
      const x=xAt(1.52*((i+.5)/count-.5),0), z=paludariumChannel(x)-1.4;
      bank.horsetail.push({x,z});
      for(const side of [-1,1]) {
        for(let j=0;j<5;j++) {
          const sx=x+(j-2)*.34, sz=z+side*(.81+.14*Math.sin(j*2.4));
          const y=paludariumFloor(sx,sz), h=water-y+.45+.36*Math.cos(i+2*j);
          b.at(sx,y,sz,1);
          b.line([0,0,0],[.09*side,h,.04],.029,models.horsetail.color);
          for(let k=1;k<=5;k++) b.piece('oval','wood',models.horsetail.accent,.015*k*side,h*k/6,.04*k/6,.042,.032,.042);
        }
      }
    }
  }
  // Keep the middle of the water column clear. River pebbles, foreground carpet and
  // larger submerged rosettes sit on the bed and remain visible through the front glass.
  for (let i=0;i<Math.ceil(columns*31*detail*Math.max(stone,leafy));i++) {
    const z=-2.2+random()*9.7;
    const x=(random()*2.22-1.11)*width(z);
    const patch=.5+.5*Math.sin(x*.67+z*.74+Math.cos(x*.94));
    b.at(x,paludariumFloor(x,z),z,1,random()*TAU);
    if (stone && random()<stone*(.36+.6*patch)) {
      const r=.075+random()**2*.39;
      b.piece('chip','stone',wetStone[i%4],0,.12*r,0,r*1.4,r*.67,r,.15,random());
    }
    if (!leafy) continue;
    if (patch>.25) {
      const spread=.65+random()*.51;
      b.piece('carpet','moss',greens[i%5],0,.04,0,spread*1.12,spread,spread,0,random()*TAU);
    }
    if(i%6===0 && z>1) epiphyte(b,random,.22+random()*.49);
    if(i%8===0 && (Math.abs(x)/width(z)>.43 || z<.1)) {
      const size=.64+1.35*random();
      rosette(b,random,i%3===0?'blade':'broad',size,8,i%9===0?'#976746':undefined);
    }
  }
  return bank;
}
