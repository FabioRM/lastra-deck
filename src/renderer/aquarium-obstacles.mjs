import * as THREE from '../../node_modules/three/build/three.module.js';
import { meshColliders } from './habitat-colliders.mjs';

const CELL = 4;
const AXES = ['x', 'y', 'z'];
const key = (x, z) => x * 65536 + z;
const probe = new THREE.Mesh(), ray = new THREE.Raycaster(), hits = [], instance = new THREE.Matrix4();
const inverse = new THREE.Matrix4(), local = new THREE.Ray(), hit = new THREE.Vector3(), low = new THREE.Vector3();
const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
ray.ray.direction.set(0, -1, 0);

// A sounding from above tests only the triangles over the cells of a grid laid on the geometry's own xz
// plane that it passes through: a scanned boulder has thousands of triangles, and testing them all costs
// a third of a millisecond. Built once per geometry; small geometries are tested whole.
const GRID = 16, soundingGrids = new WeakMap();
function soundingGrid(geometry) {
  if (soundingGrids.has(geometry)) return soundingGrids.get(geometry);
  const { position } = geometry.attributes, index = geometry.index;
  const count = (index ? index.count : position.count) / 3;
  let grid = null;
  if (count >= 200) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const sx = GRID / Math.max(1e-6, max.x - min.x), sz = GRID / Math.max(1e-6, max.z - min.z);
    const cells = Array.from({ length: GRID * GRID }, () => []);
    const cell = (value, start, scale) => THREE.MathUtils.clamp(Math.floor((value - start) * scale), 0, GRID - 1);
    for (let triangle = 0; triangle < count; triangle++) {
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < 3; k++) {
        const i = index ? index.getX(triangle * 3 + k) : triangle * 3 + k;
        x0 = Math.min(x0, position.getX(i)); x1 = Math.max(x1, position.getX(i));
        z0 = Math.min(z0, position.getZ(i)); z1 = Math.max(z1, position.getZ(i));
      }
      for (let cx = cell(x0, min.x, sx); cx <= cell(x1, min.x, sx); cx++) {
        for (let cz = cell(z0, min.z, sz); cz <= cell(z1, min.z, sz); cz++) cells[cx * GRID + cz].push(triangle);
      }
    }
    grid = { cells, box: geometry.boundingBox, sx, sz, cell, seen: new Uint32Array(count), stamp: 0 };
  }
  soundingGrids.set(geometry, grid);
  return grid;
}

// The highest point where a line straight down through (x, z) from `y` meets a mesh placed by `matrix`.
function sound(mesh, matrix, x, y, z) {
  const { geometry, material } = mesh, grid = soundingGrid(geometry);
  if (grid) {
    inverse.copy(matrix).invert();
    local.origin.set(x, y, z).applyMatrix4(inverse);
    local.direction.set(0, -1, 0).transformDirection(inverse);
  }
  let top = -Infinity;
  // A small part, or one tipped well over, is sounded whole.
  if (!grid || local.direction.y > -.5) {
    probe.geometry = geometry;
    probe.material = material;
    probe.matrixWorld.copy(matrix);
    ray.ray.origin.set(x, y, z);
    hits.length = 0;
    probe.raycast(ray, hits);
    for (const { point } of hits) top = Math.max(top, point.y);
    return top;
  }
  // Where the line crosses the top and the bottom of the geometry's box, in its own xz plane.
  const { box, sx, sz, cell, cells, seen } = grid, { position } = geometry.attributes, index = geometry.index;
  const enter = (box.max.y - local.origin.y) / local.direction.y, leave = (box.min.y - local.origin.y) / local.direction.y;
  local.at(Math.max(0, enter), hit);
  local.at(Math.max(0, leave), low);
  if (Math.max(hit.x, low.x) < box.min.x || Math.min(hit.x, low.x) > box.max.x
    || Math.max(hit.z, low.z) < box.min.z || Math.min(hit.z, low.z) > box.max.z) return top;
  const steps = Math.ceil(Math.max(Math.abs(low.x - hit.x) * sx, Math.abs(low.z - hit.z) * sz) * 4) + 1;
  const stamp = ++grid.stamp;
  const cull = material.side === THREE.FrontSide, back = material.side === THREE.BackSide;
  const fromX = hit.x, fromZ = hit.z, toX = low.x, toZ = low.z;
  for (let step = 0; step <= steps; step++) {
    const along = step / steps;
    for (const triangle of cells[cell(fromX + (toX - fromX) * along, box.min.x, sx) * GRID + cell(fromZ + (toZ - fromZ) * along, box.min.z, sz)]) {
      if (seen[triangle] === stamp) continue;
      seen[triangle] = stamp;
      for (let k = 0; k < 3; k++) corners[k].fromBufferAttribute(position, index ? index.getX(triangle * 3 + k) : triangle * 3 + k);
      const met = back ? local.intersectTriangle(corners[2], corners[1], corners[0], true, hit)
        : local.intersectTriangle(corners[0], corners[1], corners[2], cull, hit);
      if (met) top = Math.max(top, hit.applyMatrix4(matrix).y);
    }
  }
  return top;
}

// What each collider of a mesh stands for, so the surface under a point can be read from the mesh itself
// rather than from the box round it: the whole mesh, one instance, or a cluster of instances.
function sourcesOf(mesh, clusters, count) {
  let sources;
  if (!mesh.isInstancedMesh) sources = Array.from({ length: count }, () => ({ mesh, from: -1, to: 0 }));
  else if (clusters) sources = clusters.filter(([start, end]) => end > start).map(([from, to]) => ({ mesh, from, to }));
  else {
    const each = count / mesh.count;
    sources = Array.from({ length: count }, (_, i) => ({ mesh, from: Math.floor(i / each), to: Math.floor(i / each) + 1 }));
  }
  return sources.length === count ? sources : [];
}

function entryFraction(from, to, shape, radius, height, depth) {
  const {box,center,planes}=shape;
  let near = 0, far = 1;
  for (const axis of AXES) {
    const margin = axis === 'y' ? height : axis === 'z' ? depth : radius;
    const low = box.min[axis] - margin - from[axis];
    const high = box.max[axis] + margin - from[axis];
    const delta = to[axis] - from[axis];
    if (delta === 0) {
      if (low > 0 || high < 0) return Infinity;
      continue;
    }
    const entry = delta > 0 ? low : high;
    const exit = delta > 0 ? high : low;
    near = Math.max(near, entry / delta);
    far = Math.min(far, exit / delta);
    if (near > far) return Infinity;
  }
  for(const {axis,half} of planes) {
    const reach=half+Math.abs(axis.x)*radius+Math.abs(axis.y)*height+Math.abs(axis.z)*depth;
    const start=(from.x-center.x)*axis.x+(from.y-center.y)*axis.y+(from.z-center.z)*axis.z;
    const delta=(to.x-from.x)*axis.x+(to.y-from.y)*axis.y+(to.z-from.z)*axis.z;
    if(Math.abs(delta)<1e-12) {
      if(Math.abs(start)>reach) return Infinity;
    } else {
      const first=(-reach-start)/delta, last=(reach-start)/delta;
      near=Math.max(near,Math.min(first,last)); far=Math.min(far,Math.max(first,last));
      if(near>far) return Infinity;
    }
  }
  return near;
}

export function aquariumObstacles() {
  const grid = new Map();
  const movable=new Map();
  let query = 0, revision=0;

  function store(shape,records,source) {
    const bounds=shape.box;
    if (bounds.isEmpty()) return;
    const entry = { shape, box:bounds, visited:0, source };
    for (let x = Math.floor(bounds.min.x / CELL); x <= Math.floor(bounds.max.x / CELL); x++) {
      for (let z = Math.floor(bounds.min.z / CELL); z <= Math.floor(bounds.max.z / CELL); z++) {
        const index = key(x,z);
        const bucket = grid.get(index);
        if (bucket) bucket.push(entry);
        else grid.set(index,[entry]);
        records?.push({index,entry});
      }
    }
  }

  function sweep(from,to,radius,height,depth,firstOnly) {
    // Keep a small gap at shared boundaries between adjacent pieces of scenery.
    radius+=.002;
    height+=.002;
    depth+=.002;
    const id=++query;
    const top=Math.floor((Math.max(from.z,to.z)+depth)/CELL);
    const first=Math.floor((Math.min(from.z,to.z)-depth)/CELL);
    const high=Math.max(from.y,to.y)+height, low=Math.min(from.y,to.y)-height;
    let nearest=Infinity;
    for (let x=Math.floor((Math.min(from.x,to.x)-radius)/CELL); x<=Math.floor((Math.max(from.x,to.x)+radius)/CELL); x++) {
      for (let z=first; z<=top; z++) {
        const bucket=grid.get(key(x,z));
        if (!bucket) continue;
        for (const entry of bucket) {
          if (entry.visited===id || entry.box.min.y>high || entry.box.max.y<low) continue;
          entry.visited=id;
          const hit=entryFraction(from,to,entry.shape,radius,height,depth);
          if (hit===Infinity) continue;
          if (firstOnly || hit===0) return hit;
          nearest=Math.min(nearest,hit);
        }
      }
    }
    return nearest;
  }

  return {
    get revision() { return revision; },
    add(mesh, clusters, owner) {
      if (!mesh) return;
      let records;
      if(owner) {
        if(!movable.has(owner)) movable.set(owner,{parts:[],records:[]});
        const group=movable.get(owner);
        group.parts.push({mesh,clusters});
        records=group.records;
      }
      const shapes=meshColliders(mesh,clusters), sources=sourcesOf(mesh,clusters,shapes.length);
      shapes.forEach((shape,i)=>store(shape,records,sources[i]));
      // Laid out while the tank is built, so the first sounding does not hold up a frame.
      if (!soundingGrid(mesh.geometry) && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    },
    refresh(owner) {
      const group=movable.get(owner);
      if(!group) return;
      for(const {index,entry} of group.records) {
        const bucket=grid.get(index);
        bucket.splice(bucket.indexOf(entry),1);
        if(!bucket.length) grid.delete(index);
      }
      group.records.length=0;
      revision++;
      for(const {mesh,clusters} of group.parts) {
        const shapes=meshColliders(mesh,clusters), sources=sourcesOf(mesh,clusters,shapes.length);
        shapes.forEach((shape,i)=>store(shape,group.records,sources[i]));
      }
    },
    // The top of the scenery at a point, read from the meshes themselves: a rounded stone is lower towards
    // its edge than the box that stands for it in the sweeps. Below `floor`, nothing stands there.
    surface(x,z,floor=-Infinity) {
      const bucket=grid.get(key(Math.floor(x/CELL),Math.floor(z/CELL)));
      let top=floor;
      for (const {box,source} of bucket ?? []) {
        if (!source || box.max.y<=top || x<box.min.x || x>box.max.x || z<box.min.z || z>box.max.z) continue;
        const {mesh,from,to}=source;
        for (let i=from; i<to; i++) {
          if (i>=0) mesh.getMatrixAt(i,instance);
          top=Math.max(top,sound(mesh,i<0 ? mesh.matrixWorld : instance.premultiply(mesh.matrixWorld),x,box.max.y+.01,z));
        }
      }
      return top;
    },
    clear(from, to, radius, height, depth = radius) {
      return sweep(from,to,radius,height,depth,true)===Infinity;
    },
    clearance(from,to,radius,height,depth=radius) {
      const hit=sweep(from,to,radius,height,depth,false);
      return hit===Infinity ? Infinity : hit*Math.hypot(to.x-from.x,to.y-from.y,to.z-from.z);
    },
  };
}
