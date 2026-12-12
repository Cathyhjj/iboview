import { describe, expect, it } from 'vitest';
import type { Atom } from '../src/lib/importers';
import { DEFAULT_MOLECULE_APPEARANCE, normalizeMoleculeAppearance, sampleMoleculeGradient } from '../src/lib/molecule-appearance';
import { buildMolecule, buildStyledMolecule, moleculeAtomDrawRadius } from '../src/render/geometry';

const PAIR: Atom[] = [{ element: 'C', x: -0.6, y: 0, z: 0 }, { element: 'O', x: 0.6, y: 0, z: 0 }];
const OPTIONS = normalizeMoleculeAppearance({ ...DEFAULT_MOLECULE_APPEARANCE, colorMode: 'structure-gradient', gradientAxis: 'x', gradientColors: ['#ff0000', '#0000ff'] });
const VERTICES = 2562;

describe('molecular gradients', () => {
  it('limits inferred bonds without changing atoms or coordinates', () => {
    const atoms = [{ element: 'Na', x: 0, y: 0, z: 0 }, { element: 'Na', x: 3.9, y: 0, z: 0 }];
    const automatic = buildStyledMolecule(atoms, DEFAULT_MOLECULE_APPEARANCE);
    const limited = buildStyledMolecule(atoms, DEFAULT_MOLECULE_APPEARANCE, {}, [], undefined, 3);
    const spheres = buildStyledMolecule(atoms, { ...DEFAULT_MOLECULE_APPEARANCE, bonds: false });
    expect(automatic.indices.length).toBeGreaterThan(spheres.indices.length);
    expect(limited).toEqual(spheres);
    expect(atoms[1].x).toBe(3.9);
  });
  it('multiplies local size and global size without clamping the combined radius', () => {
    const atom = { element: 'C', x: 0, y: 0, z: 0 };
    const base = moleculeAtomDrawRadius(atom, DEFAULT_MOLECULE_APPEARANCE);
    for (const [global, local] of [[2, 2], [.4, .4]]) {
      const settings = { ...DEFAULT_MOLECULE_APPEARANCE, atomScale: global, bonds: false };
      const mesh = buildStyledMolecule([atom], settings, { 0: { relativeScale: local } });
      expect(Math.hypot(...Array.from(mesh.positions.slice(0, 3)))).toBeCloseTo(base * global * local, 6);
      expect(moleculeAtomDrawRadius(atom, settings, local)).toBeCloseTo(base * global * local, 6);
    }
  });
  it('round-trips ramps and bounds invalid imported settings without mutating the input', () => {
    const input = { colorMode: 'atom-gradient', gradientColors: ['#123456', '#abcdef', '#ff3344'], gradientAxis: 'z', gradientReverse: true, gradientStrength: 0.8, gradientExtent: 0.25, atomGradientSource: 'palette' };
    const normalized = normalizeMoleculeAppearance(input);
    expect(normalizeMoleculeAppearance(JSON.parse(JSON.stringify(normalized)))).toEqual(normalized);
    normalized.gradientColors[0] = '#000000';
    expect(input.gradientColors[0]).toBe('#123456');
    const bounded = normalizeMoleculeAppearance({ gradientColors: ['red', '#ffffff'], gradientAxis: 'camera', gradientStrength: 4, gradientExtent: -2 });
    expect(bounded.gradientColors).toEqual(DEFAULT_MOLECULE_APPEARANCE.gradientColors);
    expect(bounded.gradientStrength).toBe(1);
    expect(bounded.gradientExtent).toBe(.05);
    expect(bounded.gradientAxis).toBe('y');
    expect(normalizeMoleculeAppearance({ atomPalette: 'uniform', atomColor: '#123456' }).colorMode).toBe('uniform');
  });

  it('uses one continuous model-coordinate color field across different elements and bond halves', () => {
    const mesh = buildMolecule(PAIR, OPTIONS);
    const min = Math.min(...PAIR.map(atom => atom.x - moleculeAtomDrawRadius(atom, OPTIONS)));
    const max = Math.max(...PAIR.map(atom => atom.x + moleculeAtomDrawRadius(atom, OPTIONS)));
    for (let vertex = 0; vertex < mesh.positions.length / 3; vertex++) {
      const t = Math.max(0, Math.min(1, (mesh.positions[vertex * 3] - min) / (max - min)));
      expect(mesh.colors[vertex * 4]).toBeCloseTo(1 - t, 6);
      expect(mesh.colors[vertex * 4 + 1]).toBe(0);
      expect(mesh.colors[vertex * 4 + 2]).toBeCloseTo(t, 6);
      expect(mesh.colors[vertex * 4 + 3]).toBe(1);
    }
  });

  it('keeps full-structure bounds when hydrogens or selected atoms are hidden', () => {
    const atoms = [...PAIR, { element: 'H', x: 4, y: 0, z: 0 }];
    const all = buildStyledMolecule(atoms, { ...OPTIONS, bonds: false }, {}, [], 'smooth');
    const noHydrogen = buildStyledMolecule(atoms, { ...OPTIONS, hydrogens: false, bonds: false }, {}, [], 'smooth');
    const selectedHidden = buildStyledMolecule(atoms, { ...OPTIONS, bonds: false }, {}, [2], 'smooth');
    expect(noHydrogen.colors).toEqual(all.colors.slice(0, 2 * VERTICES * 4));
    expect(selectedHidden.colors).toEqual(noHydrogen.colors);
    expect(selectedHidden.positions).toEqual(noHydrogen.positions);
  });

  it('anchors each atom gradient to its own center and keeps element tints distinct', () => {
    const atoms = [{ element: 'C', x: 0, y: 0, z: 0 }, { element: 'C', x: 10, y: 0, z: 0 }, { element: 'O', x: 20, y: 0, z: 0 }];
    const settings = { ...OPTIONS, colorMode: 'atom-gradient' as const, atomGradientSource: 'element' as const, bonds: false };
    const mesh = buildMolecule(atoms, settings, 'smooth');
    expect(mesh.colors.slice(0, VERTICES * 4)).toEqual(mesh.colors.slice(VERTICES * 4, 2 * VERTICES * 4));
    expect(mesh.colors.slice(0, VERTICES * 4)).not.toEqual(mesh.colors.slice(2 * VERTICES * 4));
    expect(new Set(Array.from(mesh.colors.slice(0, VERTICES * 4)).filter((_, index) => index % 4 === 0)).size).toBeGreaterThan(20);
  });

  it('reverses ramps, supports a middle stop and compresses coverage symmetrically', () => {
    expect(sampleMoleculeGradient(0, '#888888', OPTIONS)).toEqual([1, 0, 0, 1]);
    expect(sampleMoleculeGradient(0, '#888888', { ...OPTIONS, gradientReverse: true })).toEqual([0, 0, 1, 1]);
    expect(sampleMoleculeGradient(.5, '#888888', { ...OPTIONS, gradientColors: ['#ff0000', '#00ff00', '#0000ff'] })).toEqual([0, 1, 0, 1]);
    expect(sampleMoleculeGradient(.25, '#888888', { ...OPTIONS, gradientExtent: .5 })).toEqual([1, 0, 0, 1]);
    expect(sampleMoleculeGradient(.75, '#888888', { ...OPTIONS, gradientExtent: .5 })).toEqual([0, 0, 1, 1]);
    expect(sampleMoleculeGradient(.75, '#000000', { ...OPTIONS, gradientStrength: 0 })).toEqual([0, 0, 0, 1]);
  });

  it('applies local size and color overrides to original atom indices after hiding', () => {
    const atoms = [{ element: 'H', x: -2, y: 0, z: 0 }, ...PAIR];
    const overrides = { '2': { atomScale: 1.5, colorMode: 'uniform' as const, atomColor: '#00ff00' } };
    const mesh = buildStyledMolecule(atoms, { ...DEFAULT_MOLECULE_APPEARANCE, hydrogens: false, bonds: false }, overrides, [], 'smooth');
    const first = VERTICES * 3;
    const measured = Math.hypot(mesh.positions[first] - PAIR[1].x, mesh.positions[first + 1], mesh.positions[first + 2]);
    expect(measured).toBeCloseTo(moleculeAtomDrawRadius(PAIR[1], { ...DEFAULT_MOLECULE_APPEARANCE, atomScale: 1.5 }), 6);
    expect(Array.from(mesh.colors.slice(VERTICES * 4, VERTICES * 4 + 4))).toEqual([0, 1, 0, 1]);
    expect(overrides['2'].atomScale).toBe(1.5);
  });

  it('keeps material choice independent and respects explicit uniform bond coloring', () => {
    const original = buildMolecule(PAIR, OPTIONS, 'smooth');
    const satin = buildMolecule(PAIR, { ...OPTIONS, atomMaterial: 'soft' }, 'smooth');
    expect(satin).toEqual(original);
    const uniformBonds = buildMolecule(PAIR, { ...OPTIONS, bondColorMode: 'uniform', bondColor: '#00ff00' }, 'smooth');
    expect(uniformBonds.colors.slice(0, VERTICES * 2 * 4)).toEqual(original.colors.slice(0, VERTICES * 2 * 4));
    for (let vertex = 2 * VERTICES; vertex < uniformBonds.positions.length / 3; vertex++) {
      expect(Array.from(uniformBonds.colors.slice(vertex * 4, vertex * 4 + 4))).toEqual([0, 1, 0, 1]);
    }
  });
});
