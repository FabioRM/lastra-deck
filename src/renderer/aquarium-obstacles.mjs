import { meshColliders } from './habitat-colliders.mjs';

const CELL = 4;
const AXES = ['x', 'y', 'z'];
const key = (x, z) => x * 65536 + z;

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

  function store(shape,records) {
    const bounds=shape.box;
    if (bounds.isEmpty()) return;
    const entry = { shape, box:bounds, visited:0 };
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
      for(const shape of meshColliders(mesh,clusters)) store(shape,records);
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
        for(const shape of meshColliders(mesh,clusters)) store(shape,group.records);
      }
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
