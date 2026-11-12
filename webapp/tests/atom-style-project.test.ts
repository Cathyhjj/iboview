import { describe, expect, it } from 'vitest';
import { parseXYZ } from '../src/lib/importers';
import { DEFAULT_MOLECULE_APPEARANCE } from '../src/lib/molecule-appearance';
import { DEFAULT_DISPLAY_PREFERENCES } from '../src/lib/display-preferences';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from '../src/lib/orbital-colors';
import { parseProject, serializeProject, type ProjectSnapshot } from '../src/lib/project';
import { normalizeWorkspace } from '../src/lib/workspace-state';

const snapshot: ProjectSnapshot = {
  scene: { key: 'atoms', name: 'Atom styles', kind: 'xyz', fileName: 'atoms.xyz', formula: 'N2',
    structure: parseXYZ('2\nTwo nitrogen atoms\nN 0 0 0\nN 1 0 0\n') },
  settings: { ...DEFAULT_MOLECULE_APPEARANCE, ...DEFAULT_DISPLAY_PREFERENCES,
    ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS), isovalue: .045, surface: false, spinning: false },
  colors: DEFAULT_ORBITAL_COLORS, theme: 'light',
  camera: { rotation: [0,0,0,1], center: [0,0,0], pan: [0,0], halfHeight: 5, fittedHalfHeight: 5, cameraDistance: 80 },
};

describe('portable per-atom styles', () => {
  it('saves color-only, size-only and combined local styles without changing the structure', () => {
    for (const atomOverrides of [{ 0: { color: '#abcdef' } }, { 1: { scale: .65 } }, { 0: { color: '#123456', scale: 1.8 } }]) {
      const workspace = normalizeWorkspace({ atomOverrides }, 2);
      const restored = parseProject(serializeProject({ ...snapshot, workspace }));
      expect(restored.workspace?.atomOverrides).toEqual(atomOverrides);
      expect(restored.scene.structure).toEqual(snapshot.scene.structure);
      expect(restored.settings).toEqual(snapshot.settings);
    }
  });
  it('keeps old projects valid and bounds styles to the saved atom count', () => {
    expect(parseProject(serializeProject(snapshot)).workspace).toBeUndefined();
    const restored = parseProject(serializeProject({ ...snapshot, workspace: normalizeWorkspace({
      atomOverrides: { 0: { color: '#abcdef', scale: 9 }, 1: { scale: -1 }, 9: { color: '#000000' } },
    }) }));
    expect(restored.workspace?.atomOverrides).toEqual({ 0: { color: '#abcdef', scale: 2 }, 1: { scale: .4 } });
  });
});
