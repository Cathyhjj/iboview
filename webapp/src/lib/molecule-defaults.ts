import type { DemoManifest, DisplaySettings, Scene } from '../types';
import { DEFAULT_DISPLAY_PREFERENCES } from './display-preferences';
import { DEFAULT_MOLECULE_APPEARANCE, normalizeMoleculeAppearance } from './molecule-appearance';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors, type OrbitalColors } from './orbital-colors';

export function importedOrbitalRange(peak: number): { min: number; max: number } {
  const max = Number.isFinite(peak) && peak > 0 ? peak * 0.95 : 1;
  return { min: max / 1000, max };
}

/** Factory defaults are independent of saved browser or project preferences. */
export function defaultMoleculeSettings(scene?: Scene, manifest?: DemoManifest): {
  settings: DisplaySettings;
  colors: OrbitalColors;
} {
  let isovalue = 0.045;
  if (scene?.kind === 'demo') {
    const orbital = scene.orbital ?? manifest?.orbitals.find(item => item.id === manifest.defaultOrbitalId);
    isovalue = Math.max(manifest?.isovalueMin ?? 0.015, Math.min(0.12, orbital?.isovalue ?? isovalue));
  } else if (scene?.kind === 'cube' && scene.volume) {
    const peak = Math.max(Math.abs(scene.volume.range[0]), Math.abs(scene.volume.range[1]));
    const range = importedOrbitalRange(peak);
    isovalue = Math.max(range.min, Math.min(range.max, Math.min(0.045, peak * 0.2) || 0.045));
  }
  const colors = { ...DEFAULT_ORBITAL_COLORS };
  return {
    colors,
    settings: {
      ...normalizeMoleculeAppearance(DEFAULT_MOLECULE_APPEARANCE),
      ...DEFAULT_DISPLAY_PREFERENCES,
      isovalue, surface: true, spinning: false,
      ...orbitalPhaseColors(colors),
    },
  };
}
