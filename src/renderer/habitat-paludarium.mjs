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
    b.line([0, 0, 0], [.03, tall, .02], .012, '#8a8250', 'wood', 'rod');
    b.piece('chip', 'stone', '#6b4f33', .03, tall + .09, .02, .045, .17, .045, 0, 0);
  }
}

// Keep the tube topology for collision queries: the obstacle index tests pairs of
// adjacent rings, leaving the space underneath the arch open to swimmers.
function root(b, points, baseRadius, green, random, wood) {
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
  // The arch of roots is a perch for the waterside birds.
  mesh.userData.walkable='wood';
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

  // Broken strata rise from the water into a damp, shaded rear wall.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < Math.ceil(columns * stone * 1.8); i++) {
      const u = (i + random() * .65) / (columns * stone * 1.8);
      const x = (2.36*u-1.18)*width(-5-row*3);
      const z = paludariumChannel(x) - 3.2 - row*3.1 - random()*.98;
      const y = paludariumFloor(x,z);
      const h = .95 + random()**1.25*2.00, w = 1.35 + random()*2.42;
      b.at(x,y,z,1,random()*TAU);
      if (b.hasScan && i%4===2) b.piece('scan','scanned','#777963',0,-.15,0,w*1.25,h*1.6,w*.91,.06,random(),.12);
      else b.piece('stone','stone',wetStone[i%4],0,.01,0,w,h,w*.66,.14,random(),.35*(random()-.5));
      shade(x,z,w*1.25,w*.86,.78);
      if (leafy) {
        b.at(x,y+h*.94,z,.77+random()*.73);
        for (let j=0;j<6;j++) {
          const a=j*2.4, r=random()*.48;
          b.piece('moss','moss',moss[j%4],r*Math.cos(a),.04,r*Math.sin(a),.74,.56,.67,.05,a);
        }
        if(i%3===0) rosette(b,random,'fern',1.45,6);
        if(i%3!==1) epiphyte(b,random,1.2+random()*.9);
      }
    }
  }

  if (stone) {
    // The main arch is anchored below the surface; a fork and pendant roots frame open water.
    const span = Math.min(7.5, width(-2)*.49), base = xAt(-.16,-2);
    const at = (u,y,z) => [base+span*u,y,z];
    const drift = [at(-.52,-3.65,1.8),at(-.35,-1.92,.1),at(-.14,.28,-1.4),at(.23,1.82,-2.1),
      at(.76,2.1,-1.8),at(1.13,3.38,-2.4),at(1.48,4.76,-3.5)];
    root(b,drift,.77,leafy,random,wood);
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
      b.at(x, paludariumFloor(x, z) - .04, z, 1, reed() * TAU);
      reeds(b, reed, 1.15 + reed() * .85);
    }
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
        b.at(x,.397,surface,model.size*(.74+random()*.34),random()*TAU);
      }
      plantModel(b,model,random);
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
}
