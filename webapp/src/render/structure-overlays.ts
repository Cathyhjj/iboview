import type { Atom } from '../lib/importers';
import type { MeshData } from './geometry';

type Vec3 = [number, number, number];
const subtract = (a: Vec3, b: Vec3): Vec3 => a.map((n, i) => n - b[i]) as Vec3;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a: Vec3, b: Vec3) => a.reduce((sum, n, i) => sum + n*b[i], 0);
const unit = (a: Vec3): Vec3 => a.map(n => n / Math.hypot(...a)) as Vec3;
const point = (atom: Atom): Vec3 => [atom.x, atom.y, atom.z];
export const emptyMesh = (): MeshData => ({ positions: new Float32Array(), normals: new Float32Array(), colors: new Float32Array(), indices: new Uint32Array() });

export function mergeMeshes(...meshes: MeshData[]): MeshData {
  const counts = meshes.reduce((a, m) => [a[0]+m.positions.length, a[1]+m.colors.length, a[2]+m.indices.length], [0,0,0]);
  const result = { positions: new Float32Array(counts[0]), normals: new Float32Array(counts[0]), colors: new Float32Array(counts[1]), indices: new Uint32Array(counts[2]) };
  let vertex = 0, index = 0;
  for (const mesh of meshes) {
    result.positions.set(mesh.positions, vertex*3); result.normals.set(mesh.normals, vertex*3); result.colors.set(mesh.colors, vertex*4);
    for (const value of mesh.indices) result.indices[index++] = value + vertex;
    vertex += mesh.positions.length/3;
  }
  return result;
}

class Builder {
  positions: number[] = []; normals: number[] = []; colors: number[] = []; indices: number[] = [];
  rgba: number[];
  constructor(hex: string) { const n = Number.parseInt(hex.slice(1), 16); this.rgba = [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255, 1]; }
  vertex(position: Vec3, normal: Vec3) { const i = this.positions.length/3; this.positions.push(...position); this.normals.push(...normal); this.colors.push(...this.rgba); return i; }
  finish(): MeshData { return { positions: new Float32Array(this.positions), normals: new Float32Array(this.normals), colors: new Float32Array(this.colors), indices: new Uint32Array(this.indices) }; }
  tube(a: Vec3, b: Vec3, radius: number) {
    const delta = subtract(b,a); if (Math.hypot(...delta) < 1e-8) return;
    const w=unit(delta), u=unit(cross(w, Math.abs(w[2]) < .9 ? [0,0,1] : [0,1,0])), v=cross(w,u);
    const base=this.positions.length/3, sides=10;
    for (const center of [a,b]) for (let i=0; i<sides; i++) {
      const angle=i/sides*Math.PI*2, normal = u.map((n,j)=>n*Math.cos(angle)+v[j]*Math.sin(angle)) as Vec3;
      this.vertex(center.map((n,j)=>n+radius*normal[j]) as Vec3, normal);
    }
    for (let i=0; i<sides; i++) { const j=(i+1)%sides; this.indices.push(base+i,base+j,base+i+sides,base+j,base+j+sides,base+i+sides); }
    for (const [center, sign, offset] of [[a,-1,0],[b,1,sides]] as const) {
      const normal=w.map(n=>n*sign) as Vec3, middle=this.vertex(center,normal);
      for(let i=0;i<sides;i++) { const j=(i+1)%sides; const ia=this.vertex(this.positions.slice((base+offset+i)*3,(base+offset+i)*3+3) as Vec3,normal); const ib=this.vertex(this.positions.slice((base+offset+j)*3,(base+offset+j)*3+3) as Vec3,normal); this.indices.push(middle,sign>0?ia:ib,sign>0?ib:ia); }
    }
  }
}

/** Draw the supercell envelope and its internal unit-cell grid with shared edges only once. */
export function buildCellEdges(cell: [Vec3,Vec3,Vec3], repeats: [number,number,number], hex: string, width: number): MeshData {
  const mesh=new Builder(hex);
  const cartesian=(a:number[])=>cell[0].map((_,j)=>a.reduce((sum,n,i)=>sum+n*cell[i][j],0)) as Vec3;
  for (let axis=0;axis<3;axis++) {
    const others=[0,1,2].filter(i=>i!==axis);
    for(let i=0;i<=repeats[others[0]];i++) for(let j=0;j<=repeats[others[1]];j++) {
      const start=[0,0,0]; start[others[0]]=i; start[others[1]]=j;
      const end=[...start]; end[axis]=repeats[axis]; mesh.tube(cartesian(start),cartesian(end),width);
    }
  }
  return mesh.finish();
}

/** Triangulate each supporting plane once, including faces with four or more coplanar vertices. */
export function convexHullFaces(input: Vec3[]): number[][] {
  if(input.length<3) return [];
  const span=Math.max(1,...[0,1,2].map(axis=>Math.max(...input.map(p=>p[axis]))-Math.min(...input.map(p=>p[axis])))), epsilon=span*1e-7;
  const planes=new Map<string,{normal:Vec3; vertices:number[]}>();
  for(let a=0;a<input.length-2;a++) for(let b=a+1;b<input.length-1;b++) for(let c=b+1;c<input.length;c++) {
    const crossProduct=cross(subtract(input[b],input[a]),subtract(input[c],input[a]));
    if(Math.hypot(...crossProduct)<epsilon*epsilon) continue;
    let normal=unit(crossProduct), distances=input.map(p=>dot(normal,subtract(p,input[a])));
    const positive=distances.some(n=>n>epsilon), negative=distances.some(n=>n < -epsilon);
    if(positive && negative) continue;
    if(positive || (!negative && normal.find(n=>Math.abs(n)>epsilon)! < 0)) { normal=normal.map(n=>-n) as Vec3; distances=distances.map(n=>-n); }
    const vertices=distances.flatMap((d,i)=>Math.abs(d)<=epsilon?[i]:[]), key=vertices.join(',');
    if(!planes.has(key)) planes.set(key,{normal,vertices});
  }
  const faces:number[][]=[];
  for(const {normal,vertices} of planes.values()) {
    const u=unit(cross(normal,Math.abs(normal[2])<.9?[0,0,1]:[0,1,0])), v=cross(normal,u);
    const points=vertices.map(index=>({index,x:dot(input[index],u),y:dot(input[index],v)})).sort((a,b)=>a.x-b.x||a.y-b.y);
    const turn=(a:typeof points[number],b:typeof points[number],c:typeof points[number])=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const lower:typeof points=[], upper:typeof points=[];
    for(const p of points) { while(lower.length>=2 && turn(lower.at(-2)!,lower.at(-1)!,p)<=epsilon) lower.pop(); lower.push(p); }
    for(const p of [...points].reverse()) { while(upper.length>=2 && turn(upper.at(-2)!,upper.at(-1)!,p)<=epsilon) upper.pop(); upper.push(p); }
    const hull=[...lower.slice(0,-1),...upper.slice(0,-1)].map(p=>p.index);
    for(let i=1;i<hull.length-1;i++) faces.push([hull[0],hull[i],hull[i+1]]);
  }
  return faces;
}

export function buildCoordinationPolyhedra(atoms: Atom[], centers: number[], cutoff: number, hex: string, hidden: readonly number[] = []): MeshData {
  const mesh=new Builder(hex), excluded=new Set(hidden);
  for(const index of centers) {
    if(!atoms[index] || excluded.has(index)) continue;
    const center=point(atoms[index]);
    const neighbors=atoms.flatMap((atom,i)=> i===index || excluded.has(i) ? [] : [point(atom)])
      .filter(p=> {const d=Math.hypot(...subtract(p,center)); return d>1e-7 && d<=cutoff; });
    const unique=[...new Map(neighbors.map(p=>[p.map(n=>n.toFixed(7)).join(','),p])).values()];
    if(unique.length>32) throw new Error(`Atom ${index+1} has ${unique.length} neighbors within the cutoff. Reduce the polyhedron cutoff to include at most 32 neighbors.`);
    for(const face of convexHullFaces(unique)) {
      const [a,b,c]=face.map(i=>unique[i]), normal=unit(cross(subtract(b,a),subtract(c,a)));
      mesh.indices.push(mesh.vertex(a,normal),mesh.vertex(b,normal),mesh.vertex(c,normal));
    }
  }
  return mesh.finish();
}

export function buildMeasurementLines(atoms: Atom[], indices: number[], hex='#8667b8'): MeshData {
  const mesh=new Builder(hex), points=indices.slice(-3).map(i=>atoms[i]).filter(Boolean).map(point);
  for(let i=1;i<points.length;i++) mesh.tube(points[i-1],points[i],.018);
  return mesh.finish();
}

export interface ProjectedAtom { index:number; x:number; y:number; radius:number; depth:number; worldRadius:number }
/** The visible front sphere surface wins where projected atoms overlap. */
export function pickProjectedAtom(atoms: ProjectedAtom[], x:number, y:number): number | undefined {
  let picked:number|undefined, front=-Infinity;
  for(const atom of atoms) {
    const distance=Math.hypot(x-atom.x,y-atom.y), hitRadius=Math.max(6,atom.radius);
    if(distance>hitRadius) continue;
    const fraction=Math.min(1,distance/Math.max(.001,atom.radius));
    const depth=atom.depth+atom.worldRadius*Math.sqrt(1-fraction*fraction);
    if(depth>front) { front=depth; picked=atom.index; }
  }
  return picked;
}
