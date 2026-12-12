import { describe, expect, it } from 'vitest';
import type { DemoManifest, Orbital, Scene } from '../src/types';
import type { ParsedCube } from '../src/lib/importers';
import { cameraKeyForStructure } from '../src/lib/camera-storage';
import { DEFAULT_MOLECULE_APPEARANCE } from '../src/lib/molecule-appearance';
import { defaultMoleculeSettings, importedOrbitalRange } from '../src/lib/molecule-defaults';
import {
  loadMoleculeViewPreferences, moleculeViewPreferences, saveMoleculeViewPreferences,
} from '../src/lib/molecule-view-preferences';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from '../src/lib/orbital-colors';
import { loadOrbitalSurfacePreferences, saveOrbitalSurfacePreferences } from '../src/lib/orbital-surface-storage';

const orbital = (id: string, isovalue: number): Orbital => ({
  id, label: id, description: '', occupation: 2, cubeUrl: `${id}.cube`, isovalue,
});
const defaultOrbital = orbital('default', 0.055);
const otherOrbital = orbital('other', 0.077);
const manifest: DemoManifest = {
  id: 'example', name: 'Example', formula: 'C', xyzUrl: 'example.xyz', defaultOrbitalId: defaultOrbital.id,
  source: { file: 'example.xml', description: '' }, method: 'IBO', grid: { spacingBohr: 0.2 },
  orbitals: [defaultOrbital, otherOrbital],
};
const scene = (kind: Scene['kind'] = 'xyz', x = 0): Scene => ({
  key: `scene-${x}`, name: 'Example', formula: 'C', fileName: `example.${kind}`, kind,
  structure: { atoms: [{ element: 'C', x, y: 0, z: 0 }], xyz: `1\nExample\nC ${x} 0 0\n` },
});
const cubeScene = (range: ParsedCube['range'], x = 0): Scene => {
  const value = scene('cube', x);
  return { ...value, volume: { ...value.structure, cube: 'cube data', dimensions: [2, 2, 2], range } };
};

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
}

describe('factory molecule defaults', () => {
  it('returns native appearance and phase colors, default material and opacity, with the surface on and spin off', () => {
    const { settings, colors } = defaultMoleculeSettings();
    expect(colors).toEqual(DEFAULT_ORBITAL_COLORS);
    expect(settings).toEqual({
      ...DEFAULT_MOLECULE_APPEARANCE, opacity: 0.55, material: 'extra',
      isovalue: 0.045, surface: true, spinning: false, ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS),
    });
    expect(settings.atomPalette).toBe('native');
    expect(colors.palette).toBe('iboview');
    expect(colors.gradientExtent).toBe(0.2);
    expect(colors.gradientStrength).toBe(1);
    expect(settings).not.toHaveProperty('orbitalGradient');
    expect(settings).not.toHaveProperty('theme');
    expect(settings).not.toHaveProperty('camera');
  });

  it('returns independent settings, nested element colors and orbital colors on every call', () => {
    const first = defaultMoleculeSettings();
    const second = defaultMoleculeSettings();
    first.settings.elementColors.C = '#123456';
    first.settings.style = 'wireframe';
    first.colors.palette = 'plasma';
    first.colors.gradientStrength = 0;
    expect(second).toEqual(defaultMoleculeSettings());
    expect(second.settings).not.toBe(first.settings);
    expect(second.settings.elementColors).not.toBe(first.settings.elementColors);
    expect(second.settings.elementColors).not.toBe(DEFAULT_MOLECULE_APPEARANCE.elementColors);
    expect(second.colors).not.toBe(DEFAULT_ORBITAL_COLORS);
    expect(DEFAULT_MOLECULE_APPEARANCE.elementColors).toEqual({});
    expect(DEFAULT_ORBITAL_COLORS.palette).toBe('iboview');
    expect(DEFAULT_ORBITAL_COLORS.gradientStrength).toBe(1);
  });

  it('uses the supplied target demo orbital threshold rather than another selected or remembered orbital', () => {
    const current = { ...scene('demo'), orbital: otherOrbital };
    expect(defaultMoleculeSettings(current, manifest).settings.isovalue).toBe(0.077);
    expect(defaultMoleculeSettings({ ...current, orbital: defaultOrbital }, manifest).settings.isovalue).toBe(0.055);
    expect(current.orbital).toBe(otherOrbital);
  });

  it('uses the manifest default orbital when the scene has no orbital metadata', () => {
    expect(defaultMoleculeSettings(scene('demo'), manifest).settings.isovalue).toBe(0.055);
    expect(defaultMoleculeSettings(scene('demo')).settings.isovalue).toBe(0.045);
  });

  it.each([[0.001, undefined, 0.015], [0.001, 0.002, 0.002], [0.5, 0.002, 0.12], [0.025, 0.002, 0.025]])
    ('bounds demo threshold %s by minimum %s to %s', (isovalue, isovalueMin, expected) => {
      expect(defaultMoleculeSettings({ ...scene('demo'), orbital: orbital('target', isovalue) },
        { ...manifest, isovalueMin }).settings.isovalue).toBe(expected);
    });

  it.each([
    [[-0.01, 0.004], 0.002], [[-0.02, 0.1], 0.02], [[-0.25, 0.01], 0.045],
    [[-100, 1], 0.095], [[0, 0], 0.045], [[-0.000001, 0.0000002], 0.0000002],
  ] as const)('uses the imported Cube peak and range for %j', (range, expected) => {
    const value = cubeScene([...range]);
    const before = JSON.stringify(value);
    expect(defaultMoleculeSettings(value, manifest).settings.isovalue).toBeCloseTo(expected, 12);
    expect(JSON.stringify(value)).toBe(before);
  });

  it('keeps the XYZ default independent of demo metadata or a stray field', () => {
    expect(defaultMoleculeSettings({ ...cubeScene([-100, 1]), kind: 'xyz', orbital: otherOrbital }, manifest)
      .settings.isovalue).toBe(0.045);
    expect(defaultMoleculeSettings(scene('cube')).settings.isovalue).toBe(0.045);
  });

  it('can persist a reset for one geometry without changing another molecule or its surface', () => {
    const storage = memoryStorage();
    const firstScene = cubeScene([-0.01, 0.004]);
    const firstKey = cameraKeyForStructure(firstScene.structure.atoms);
    const secondKey = cameraKeyForStructure(scene('xyz', 1).structure.atoms);
    const defaults = defaultMoleculeSettings(firstScene);
    const customized = moleculeViewPreferences({ ...defaults.settings, style: 'wireframe',
      opacity: 0.8, material: 'soft', atomPalette: 'studio', elementColors: { C: '#123456' } },
    { ...defaults.colors, palette: 'plasma', reversed: true, gradientExtent: 0.8, gradientStrength: 1.8 });
    for (const key of [firstKey, secondKey]) {
      saveMoleculeViewPreferences(key, customized, storage);
      saveOrbitalSurfacePreferences(key, { isovalue: 0.075, surface: false }, storage);
    }
    saveMoleculeViewPreferences(firstKey, moleculeViewPreferences(defaults.settings, defaults.colors), storage);
    saveOrbitalSurfacePreferences(firstKey, defaults.settings, storage);
    expect(loadMoleculeViewPreferences(firstKey, storage)).toEqual(moleculeViewPreferences(defaults.settings, defaults.colors));
    expect(loadOrbitalSurfacePreferences(firstKey, storage)).toEqual({ isovalue: 0.002, surface: true });
    expect(loadMoleculeViewPreferences(secondKey, storage)).toEqual(customized);
    expect(loadOrbitalSurfacePreferences(secondKey, storage)).toEqual({ isovalue: 0.075, surface: false });
    expect(defaults.settings).not.toHaveProperty('orbitalGradient');
  });
});

describe('imported orbital slider range', () => {
  it.each([[0.01, 0.0000095, 0.0095], [2, 0.0019, 1.9], [0, 0.001, 1], [-1, 0.001, 1],
    [NaN, 0.001, 1], [Infinity, 0.001, 1]])('uses peak %s to produce %s–%s', (peak, min, max) => {
    const range = importedOrbitalRange(peak);
    expect(range.min).toBeCloseTo(min, 12);
    expect(range.max).toBeCloseTo(max, 12);
  });
});
