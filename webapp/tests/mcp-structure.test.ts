import { describe, expect, it } from 'vitest';
import type { CrystalData } from '../src/lib/crystal';
import { parseXYZ } from '../src/lib/importers';
import { getCoordination, listAtoms, measureAtoms } from '../src/mcp/structure';
import type { Scene } from '../src/types';

const molecule: Scene = {
  name: 'Test', key: 'test', fileName: 'test.xyz', kind: 'xyz', formula: 'FeO2',
  structure: parseXYZ('3\nprivate source comment\nFe 0 0 0\nO 1 0 0\nO -1 1 0\n'),
};

describe('MCP structure queries', () => {
  it('paginates filtered atoms without changing the IDs used by the viewer', () => {
    expect(listAtoms(molecule, { element: 'o', limit: 1 })).toEqual({
      coordinateUnit: 'Å', offset: 0, nextOffset: 1, total: 2, atoms: [{ id: 2, element: 'O', x: 1, y: 0, z: 0 }],
    });
    expect(listAtoms(molecule, { element: 'O', offset: 1 })).toMatchObject({
      nextOffset: null, total: 2, atoms: [{ id: 3 }],
    });
    expect(listAtoms(molecule, { element: 'FE' }).atoms.map(atom => atom.id)).toEqual([1]);
    expect(listAtoms(molecule, { offset: 3 }).atoms).toEqual([]);
    for (const options of [{ limit: 0 }, { limit: 101 }, { offset: -1 }, { offset: 0.5 }, { element: 'Fe1' }]) {
      expect(() => listAtoms(molecule, options)).toThrow();
    }
  });

  it('retains numeric precision for distances and angles with the middle atom as vertex', () => {
    expect(measureAtoms(molecule, [1, 3])).toEqual({ atomIds: [1, 3], kind: 'distance', distanceAngstrom: Math.SQRT2 });
    expect(measureAtoms(molecule, [2, 1, 3])).toEqual({
      atomIds: [2, 1, 3], kind: 'angle', angleDegrees: 135, distancesAngstrom: [1, Math.SQRT2],
    });
  });

  it('rejects invalid IDs and undefined angles', () => {
    for (const ids of [[1], [1, 2, 3, 4], [1, 0], [1, 4], [1, 2.2], [2, 2], [1, 2, 1]]) {
      expect(() => measureAtoms(molecule, ids)).toThrow();
    }
    const structure = parseXYZ('3\n\nH 0 0 0\nH 0 0 0\nH 0 1 1\n');
    expect(() => measureAtoms({ ...molecule, structure }, [1, 2, 3])).toThrow(/coincident/);
  });

  it('summarizes finite neighbors without leaking source comments or raw arrays', () => {
    const result = getCoordination(molecule, { centerId: 2, radius: 3, element: 'fe' });
    expect(result).toMatchObject({
      center: { id: 2, element: 'O' }, element: 'Fe', radius: 3, tolerance: 0.1, periodic: false,
      distanceUnit: 'Å', neighborCount: 1, shellCount: 1, truncated: false,
      shells: [{ id: 1, element: 'Fe', count: 1, min: 1, max: 1, mean: 1 }],
    });
    expect(result).not.toHaveProperty('neighbors');
    expect(JSON.stringify(result)).not.toContain('private source comment');
    for (const patch of [{ centerId: 0 }, { radius: 0 }, { radius: 13 }, { tolerance: NaN }, { tolerance: 2 }]) {
      expect(() => getCoordination(molecule, { centerId: 1, radius: 3, ...patch })).toThrow();
    }
  });

  it('uses displayed replicas for IDs and the full lattice for periodic counts', () => {
    const crystal: CrystalData = {
      format: 'poscar', source: '', cell: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], atoms: [molecule.structure.atoms[0]],
    };
    const structure = parseXYZ('2\nDisplayed replicas\nFe 0 0 0\nFe 1 0 0\n');
    const scene: Scene = { ...molecule, kind: 'crystal', crystal, structure };
    expect(getCoordination(scene, { centerId: 2, radius: 1 })).toMatchObject({
      center: { id: 2, x: 1 }, periodic: true, cell: crystal.cell, neighborCount: 6, shells: [{ count: 6 }],
    });
    const many = getCoordination(scene, { centerId: 2, radius: 12, tolerance: 0 });
    expect(many.shellCount).toBeGreaterThan(100);
    expect(many.truncated).toBe(true);
    expect(many.shells).toHaveLength(100);
    expect(many.neighborCount).toBeGreaterThan(many.shells.reduce((sum, shell) => sum + shell.count, 0));
  });
});
