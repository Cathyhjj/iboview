import { describe, expect, it } from 'vitest';
import { buildCellEdges, buildCoordinationPolyhedra, convexHullFaces, pickProjectedAtom, mergeMeshes, buildMeasurementLines, emptyMesh } from '../src/render/structure-overlays';

describe('coordination geometry', () => {
  it('triangulates cube faces once rather than drawing all coplanar triples', () => {
    const points: [number,number,number][] = [-1,1].flatMap(x=>[-1,1].flatMap(y=>[-1,1].map(z=>[x,y,z] as [number,number,number])));
    expect(convexHullFaces(points)).toHaveLength(12);
    const tetrahedron: [number,number,number][] = [[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]];
    expect(convexHullFaces(tetrahedron)).toHaveLength(4);
  });
  it('uses only boundary vertices of a planar face', () => {
    const square: [number,number,number][] = [[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[0,0,0],[0,-1,0]];
    const faces=convexHullFaces(square);
    expect(faces).toHaveLength(2);
    expect(faces.flat()).not.toContain(4);
    expect(faces.flat()).not.toContain(5);
  });
  it('uses cutoff and hidden atoms and rejects excessive coordination instead of silently truncating', () => {
    const atoms=[{element:'Fe',x:0,y:0,z:0}, ...[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].map(([x,y,z])=>({element:'O',x,y,z}))];
    expect(buildCoordinationPolyhedra(atoms,[0],1.1,'#aa88cc').indices.length).toBe(24);
    expect(buildCoordinationPolyhedra(atoms,[0],.5,'#aa88cc').indices.length).toBe(0);
    expect(buildCoordinationPolyhedra(atoms,[0],1.1,'#aa88cc',[0]).indices.length).toBe(0);
    const excessive=Array.from({length:34},(_,i)=>({element:'O',x:Math.cos(i),y:Math.sin(i),z:i/100}));
    expect(()=>buildCoordinationPolyhedra([{element:'Fe',x:0,y:0,z:0},...excessive],[0],2,'#aa88cc')).toThrow(/at most 32/);
  });
});

describe('structure overlays and picking', () => {
  it('constructs a nonorthogonal repeated cell in Cartesian coordinates', () => {
    const cell=buildCellEdges([[2,0,0],[1,3,0],[.5,.3,4]],[2,1,1],'#aaaaaa',.02);
    const bounds=[0,1,2].map(axis=>Math.max(...cell.positions.filter((_,i)=>i%3===axis)));
    expect(bounds[0]).toBeCloseTo(5.5,1); expect(bounds[1]).toBeCloseTo(3.3,1); expect(bounds[2]).toBeCloseTo(4,1);
    expect(cell.indices.length).toBeGreaterThan(0);
  });
  it('chooses the visible sphere surface when projections overlap', () => {
    const back={index:1,x:100,y:100,radius:20,worldRadius:1,depth:0};
    const front={...back,index:2,depth:2};
    expect(pickProjectedAtom([front,back],100,100)).toBe(2);
    expect(pickProjectedAtom([front,back],125,100)).toBeUndefined();
    expect(pickProjectedAtom([{...back,radius:2}],104,100)).toBe(1);
  });
  it('merges cell and measurement geometry with valid remapped indices', () => {
    const line=buildMeasurementLines([{element:'C',x:0,y:0,z:0},{element:'C',x:1,y:0,z:0}],[0,1]);
    const merged=mergeMeshes(emptyMesh(),line,line);
    expect(merged.positions.length).toBe(line.positions.length*2);
    expect(merged.indices.slice(line.indices.length)).toEqual(line.indices.map(i=>i+line.positions.length/3));
  });
});
