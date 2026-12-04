import * as THREE from '../../node_modules/three/build/three.module.js';

// A transformed local box retains the directions of its edges, including under
// nested non-uniform scales. The enclosing world box only selects nearby candidates.
const worldAxes=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
const normal=new THREE.Vector3(), difference=new THREE.Vector3();

function extent(edges,axis) {
  return Math.abs(edges[0].dot(axis))+Math.abs(edges[1].dot(axis))+Math.abs(edges[2].dot(axis));
}

function collider(local,matrix) {
  const box=local.clone().applyMatrix4(matrix);
  const center=local.getCenter(new THREE.Vector3()).applyMatrix4(matrix);
  const half=local.getSize(new THREE.Vector3()).multiplyScalar(.5);
  const edges=worldAxes.map((_,i)=>new THREE.Vector3().setFromMatrixColumn(matrix,i).multiplyScalar(half.getComponent(i)));
  const faces=edges.map((_,i)=>new THREE.Vector3().crossVectors(edges[(i+1)%3],edges[(i+2)%3]).normalize());
  // Remaining separating axes for a sweep against an axis-aligned animal envelope.
  const planes=[];
  function axis(n) {
    if(n.lengthSq()<1e-12) return;
    n.normalize();
    if(worldAxes.some(a=>Math.abs(a.dot(n))>1-1e-9) || planes.some(p=>Math.abs(p.axis.dot(n))>1-1e-9)) return;
    planes.push({axis:n.clone(),half:extent(edges,n)});
  }
  for(const face of faces) axis(face);
  for(const edge of edges) for(const a of worldAxes) axis(normal.crossVectors(edge,a));
  return {box,center,edges,faces,planes};
}

const tubeBounds=new WeakMap();
function localBounds(geometry) {
  if(!geometry.boundingBox) geometry.computeBoundingBox();
  const torus=geometry.type==='TorusGeometry';
  if(!torus && geometry.type!=='TubeGeometry') return [geometry.boundingBox];
  if(tubeBounds.has(geometry)) return tubeBounds.get(geometry);
  const {radialSegments,tubularSegments}=geometry.parameters;
  const vertices=geometry.attributes.position, point=new THREE.Vector3(), boxes=[];
  for(let ring=0;ring<tubularSegments;ring+=2) {
    const box=new THREE.Box3();
    const end=Math.min(ring+2,tubularSegments);
    for(let r=ring;r<=end;r++) for(let side=0;side<=radialSegments;side++) {
      const i=torus ? side*(tubularSegments+1)+r : r*(radialSegments+1)+side;
      box.expandByPoint(point.fromBufferAttribute(vertices,i));
    }
    boxes.push(box);
  }
  tubeBounds.set(geometry,boxes);
  return boxes;
}

export function meshColliders(mesh,clusters) {
  mesh.updateWorldMatrix(true,false);
  const bounds=localBounds(mesh.geometry);
  if(!mesh.isInstancedMesh) return bounds.map(box=>collider(box,mesh.matrixWorld));
  const result=[],matrix=new THREE.Matrix4();
  if(clusters) {
    // Coral polyp clusters are small and numerous. Keep one box in the mesh's
    // own coordinates so a rotation in the editor also rotates the cluster.
    const part=new THREE.Box3();
    for(const [start,end] of clusters) {
      const group=new THREE.Box3();
      for(let i=start;i<end;i++) {
        mesh.getMatrixAt(i,matrix);
        group.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(matrix));
      }
      if(!group.isEmpty()) result.push(collider(group,mesh.matrixWorld));
    }
  } else for(let i=0;i<mesh.count;i++) {
    mesh.getMatrixAt(i,matrix); matrix.premultiply(mesh.matrixWorld);
    for(const box of bounds) result.push(collider(box,matrix));
  }
  return result;
}

// Penetration depth on the least-overlapping separating axis, in world units.
export function overlapDepth(a,b) {
  if(!a.box.intersectsBox(b.box)) return 0;
  difference.subVectors(a.center,b.center);
  let depth=Infinity;
  function overlap(axis) {
    if(axis.lengthSq()<1e-12) return true;
    const distance=extent(a.edges,axis)+extent(b.edges,axis)-Math.abs(difference.dot(axis));
    depth=Math.min(depth,distance);
    return depth>0;
  }
  for(const axis of a.faces) if(!overlap(axis)) return 0;
  for(const axis of b.faces) if(!overlap(axis)) return 0;
  for(const u of a.edges) for(const v of b.edges) {
    normal.crossVectors(u,v);
    if(normal.lengthSq()>1e-12 && !overlap(normal.normalize())) return 0;
  }
  return depth;
}
