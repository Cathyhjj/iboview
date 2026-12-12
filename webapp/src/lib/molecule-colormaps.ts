import { isAthenaColormap, sampleColormap, type AthenaColormap } from './palettes/athena-colormaps';
import { isPlotPalette, normalizePlotColorRange, spectrumColors, type PlotPalette } from './palettes/athena-plot-colors';

export interface AtomCmap {
  palette: PlotPalette;
  reversed: boolean;
  vmin: number;
  vmax: number;
  elements: string[];
}

export interface GradientCmap {
  palette: AthenaColormap;
  vmin: number;
  vmax: number;
}

const ELEMENTS = new Set(('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn ' +
  'Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce ' +
  'Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Hf Ta W Re Os Ir Pt Au Hg Tl Pb Bi Po At Rn ' +
  'Fr Ra Ac Th Pa U Np Pu Am Cm Bk Cf Es Fm Md No Lr Rf Db Sg Bh Hs Mt Ds Rg Cn Nh Fl Mc Lv Ts Og').split(' '));

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function range(input: Record<string, unknown>): { vmin: number; vmax: number } {
  return normalizePlotColorRange({
    vmin: typeof input.vmin === 'number' ? input.vmin : undefined,
    vmax: typeof input.vmax === 'number' ? input.vmax : undefined,
  });
}

export function normalizeAtomCmap(value: unknown): AtomCmap | null {
  const input = record(value);
  if (!input || !isPlotPalette(input.palette) || !Array.isArray(input.elements)) return null;
  const elements = new Set<string>();
  for (const element of input.elements) if (typeof element === 'string' && ELEMENTS.has(element)) elements.add(element);
  if (!elements.size) return null;
  return { palette: input.palette, reversed: input.reversed === true, ...range(input), elements: [...elements].sort() };
}

export function normalizeGradientCmap(value: unknown): GradientCmap | null {
  const input = record(value);
  if (!input || !isAthenaColormap(input.palette)) return null;
  return { palette: input.palette, ...range(input) };
}

export function atomCmapColor(element: string, cmap: AtomCmap): string | undefined {
  const index = cmap.elements.indexOf(element);
  return index < 0 ? undefined : spectrumColors(cmap.elements.length, cmap)[index];
}

export function gradientCmapColor(amount: number, cmap: GradientCmap, reversed: boolean): string {
  const position = cmap.vmin + Math.max(0, Math.min(1, amount)) * (cmap.vmax - cmap.vmin);
  return sampleColormap(cmap.palette, reversed ? 1 - position : position);
}
