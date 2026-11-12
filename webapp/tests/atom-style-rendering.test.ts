import { describe, expect, it } from 'vitest';
import * as geometry from '../src/render/geometry';
import { NativeIboRenderer } from '../src/render/NativeIboRenderer';

const { moleculeAtomDrawRadius } = geometry;
type Options = Parameters<typeof geometry.buildMolecule>[1];
type Overrides = Record<string, { color?: string; scale?: number }>;

// Exercise local styles through either public molecule builder.
function buildMolecule(items: typeof atoms, appearance: Options, _quality = 'fast', overrides: Overrides = {}) {
  const styled = (geometry as typeof geometry & { buildStyledMolecule?: (
    items: typeof atoms, appearance: Options, overrides: Record<string, object>,
  ) => geometry.MeshData }).buildStyledMolecule;
  if (styled) return styled(items, appearance, Object.fromEntries(Object.entries(overrides).map(([index, style]) => [index, {
    ...(style.color ? { atomColor: style.color, colorMode: 'uniform', elementColors: {} } : {}),
    ...(style.scale !== undefined ? { relativeScale: style.scale } : {}),
  }])));
  return geometry.buildMolecule(items, appearance, 'fast', overrides);
}

const options = { style: 'spheres', hydrogens: false, atomScale: 1.4, hydrogenScale: .8 } as const;
const atoms = [
  { element: 'H', x: 0, y: 0, z: 0 },
  { element: 'N', x: 4, y: 0, z: 0 },
  { element: 'N', x: 8, y: 0, z: 0 },
];

function renderer() {
  return Object.assign(Object.create(NativeIboRenderer.prototype) as NativeIboRenderer, {
    canvas: { width: 1600, height: 1200, clientWidth: 800, clientHeight: 600 },
    quaternion: [0, 0, 0, 1], center: [0, 0, 0], pan: [0, 0], halfHeight: 5, cameraDistance: 60,
  });
}

describe('individual atom render styles', () => {
  it('keeps overrides on their source index when hydrogens are hidden and leaves the same-element neighbor unchanged', () => {
    const baseline = buildMolecule(atoms, options);
    const changed = buildMolecule(atoms, options, 'fast', { 1: { color: '#00ff00', scale: 1.5 } });
    const vertices = baseline.positions.length / 6;
    const radius = moleculeAtomDrawRadius(atoms[1], options);
    for (let i = 0; i < vertices; i++) {
      expect(Math.hypot(changed.positions[i * 3] - 4, changed.positions[i * 3 + 1], changed.positions[i * 3 + 2])).toBeCloseTo(radius * 1.5, 6);
      expect(Array.from(changed.colors.slice(i * 4, i * 4 + 4))).toEqual([0, 1, 0, 1]);
    }
    expect(changed.positions.slice(vertices * 3)).toEqual(baseline.positions.slice(vertices * 3));
    expect(changed.colors.slice(vertices * 4)).toEqual(baseline.colors.slice(vertices * 4));
    expect(changed.indices).toEqual(baseline.indices);
    expect(atoms[1]).toEqual({ element: 'N', x: 4, y: 0, z: 0 });
  });

  it.each(['ball-stick', 'stick', 'wireframe', 'space-fill', 'spheres'] as const)('scales the display radius in %s without changing connectivity', style => {
    const appearance = { ...options, style, hydrogens: true, bondScale: .8 };
    const atom = atoms[0];
    const base = moleculeAtomDrawRadius(atom, appearance);
    expect(moleculeAtomDrawRadius(atom, appearance, 1.5)).toBeCloseTo(base * 1.5);
    expect(moleculeAtomDrawRadius(atom, appearance, 10)).toBeCloseTo(base * 2);
    expect(moleculeAtomDrawRadius(atom, appearance, NaN)).toBe(base);
    const pair = [{ element: 'N', x: 0, y: 0, z: 0 }, { element: 'N', x: 1.2, y: 0, z: 0 }];
    const spheres = pair.reduce((total, item) => total + buildMolecule([item], appearance).positions.length, 0);
    const expectedBonds = style !== 'space-fill' && style !== 'spheres';
    expect(buildMolecule(pair, appearance, 'fast', { 0: { scale: .4 } }).positions.length > spheres).toBe(expectedBonds);
    expect(buildMolecule(pair, appearance).positions.length > spheres).toBe(expectedBonds);
  });
});

describe('atom picking projection', () => {
  it('projects actual atom radius in CSS pixels, following zoom', () => {
    const view = renderer();
    view.projectSphere({ x: 1, y: 1, z: 0 }, .5).slice(0, 3).forEach((value, axis) => expect(value).toBeCloseTo([460, 240, 30][axis]));
    Object.assign(view, { halfHeight: 2.5 });
    view.projectSphere({ x: 1, y: 1, z: 0 }, .5).slice(0, 3).forEach((value, axis) => expect(value).toBeCloseTo([520, 180, 60][axis]));
  });

  it('hits enlarged edges and orders overlapping atoms by their visible front surface', () => {
    const view = renderer(), center = { x: 0, y: 0, z: 0 };
    expect(view.pickSphere(center, .5, 445, 300)).toBeUndefined();
    expect(view.pickSphere(center, 1, 445, 300)).toBeCloseTo(60 - Math.sqrt(1 - .75 ** 2));
    const frontSmall = view.pickSphere({ x: 0, y: 0, z: .5 }, .25, 400, 300)!;
    const backLarge = view.pickSphere(center, 1, 400, 300)!;
    expect(backLarge).toBeLessThan(frontSmall);
    expect(view.pickSphere(center, 1, 500, 300)).toBeUndefined();
  });

  it('follows camera rotation, center and pan and rejects clipped atoms', () => {
    const view = renderer();
    Object.assign(view, { quaternion: [0, 0, Math.SQRT1_2, Math.SQRT1_2], center: [1, 2, 0], pan: [.5, -.5] });
    const atom = { x: 2, y: 2, z: 3 };
    const [x, y] = view.project(atom);
    expect(view.pickSphere(atom, .5, x, y)).toBeCloseTo(56.5);
    expect(view.pickSphere({ ...atom, z: 60 }, .5, x, y)).toBeUndefined();
    expect(view.pickSphere({ ...atom, z: -70 }, .5, x, y)).toBeUndefined();
  });
});
