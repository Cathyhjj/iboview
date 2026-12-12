import { describe, expect, it } from 'vitest';
import { measurement, normalizeWorkspace, remapWorkspace } from '../src/lib/workspace-state';
import { parseCrystal, expandCrystal } from '../src/lib/crystal';
import { parseProject, serializeProject, type ProjectSnapshot } from '../src/lib/project';
import { DEFAULT_MOLECULE_APPEARANCE } from '../src/lib/molecule-appearance';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from '../src/lib/orbital-colors';

const atoms = [{ element: 'O', x: 0, y: 0, z: 0 }, { element: 'H', x: 1, y: 0, z: 0 }, { element: 'H', x: 0, y: 1, z: 0 }];
const source = `test cell\n1\n3 0 0\n0 3 0\n0 0 3\nNa Cl\n1 1\nDirect\n0 0 0\n.5 .5 .5\n`;

describe('structure workspace', () => {
  it('measures distance and angles with the middle atom as the angle vertex', () => {
    expect(measurement(atoms, [0, 1])).toBe('1.000 Å');
    expect(measurement(atoms, [1, 0, 2])).toBe('90.00° · 1.000 / 1.000 Å');
    expect(measurement(atoms, [0, 0, 1])).toContain('undefined');
  });
  it('bounds imported scene settings and discards out-of-range atom selections', () => {
    const result = normalizeWorkspace({ repeats: [100, -1, NaN], groups: [{ id: 'g', name: 'shell', indices: [0, 0, 9, -1] }],
      hiddenAtoms: [1, 20], atomOverrides: { 0: { color: '#fedcba', scale: 3 }, 5: { color: '#000000' } }, background: 'javascript:bad' }, 3);
    expect(result.repeats).toEqual([8, 1, 1]);
    expect(result.groups[0].indices).toEqual([0]);
    expect(result.atomOverrides).toEqual({ 0: { color: '#fedcba', scale: 2 } });
    expect(result.hiddenAtoms).toEqual([1]);
    expect(result.background).toBe('');
  });
  it('preserves local styles and named groups by physical atom when repeats reorder atoms', () => {
    const state = normalizeWorkspace({ atomOverrides: { 0: { color: '#123456' } }, groups: [{ id: 'g', name: 'oxygen', indices: [0] }], hiddenAtoms: [2] }, 3);
    const reordered = [atoms[2], atoms[0], atoms[1]];
    const result = remapWorkspace(state, atoms, reordered);
    expect(result.atomOverrides).toEqual({ 1: { color: '#123456' } });
    expect(result.groups[0].indices).toEqual([1]);
    expect(result.hiddenAtoms).toEqual([0]);
  });
  it('round trips crystal source, supercell, local styles and structure gradients in projects', () => {
    const crystal = parseCrystal(source, 'poscar');
    const original: ProjectSnapshot = {
      scene: { key: 'salt', kind: 'crystal', name: 'Salt', formula: 'ClNa', fileName: 'POSCAR', crystal, structure: expandCrystal(crystal, [1,1,1]) },
      workspace: normalizeWorkspace({ depthOpacity: { enabled: true, near: 1, middle: .7, far: .08, middleDepth: .4 }, repeats: [2,2,2], groups: [{ id: 'shell', name: 'Metal centers', indices: [0,2,4] }], atomOverrides: { 4: { color: '#fedcba' } }, polyhedraCenters: [4], hiddenAtoms: [6] }, 16),
      settings: { ...DEFAULT_MOLECULE_APPEARANCE, colorMode: 'structure-gradient', gradientColors: ['#112233','#aabbcc'],
        gradientReverse: true, gradientAxis: 'y', gradientExtent: .6, ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS),
        isovalue: .045, opacity: .5, surface: false, spinning: false, material: 'shiny' },
      colors: DEFAULT_ORBITAL_COLORS, camera: { rotation: [0,0,0,1], center: [0,0,0], pan: [0,0], halfHeight: 10, fittedHalfHeight: 10, cameraDistance: 80 }, theme: 'light',
    };
    const restored = parseProject(serializeProject(original));
    expect(restored.scene.crystal).toEqual(crystal);
    expect(restored.workspace).toEqual(original.workspace);
    expect(restored.settings).toEqual(original.settings);
    expect(expandCrystal(restored.scene.crystal!, restored.workspace!.repeats).atoms).toHaveLength(16);
    const changed = JSON.parse(serializeProject(original));
    changed.scene.xyz = changed.scene.xyz.replace('Na 0 0 0', 'Na 1 0 0');
    if (changed.scene.xyz !== original.scene.structure.xyz) expect(() => parseProject(JSON.stringify(changed))).toThrow(/do not match/);
  });
});
