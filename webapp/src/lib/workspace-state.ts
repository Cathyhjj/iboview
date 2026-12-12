import type { Atom } from './importers';
import { DEFAULT_DEPTH_OPACITY, normalizeDepthOpacity, type DepthOpacityProfile } from './depth-opacity';

export interface AtomStyle { color?: string; scale?: number }
export interface SelectionGroup { id: string; name: string; indices: number[] }
export interface WorkspaceState {
  structureVisible: boolean;
  cellVisible: boolean;
  cellColor: string;
  cellWidth: number;
  bondDistanceLimit: number;
  repeats: [number, number, number];
  hiddenAtoms: number[];
  atomOverrides: Record<string, AtomStyle>;
  groups: SelectionGroup[];
  polyhedraVisible: boolean;
  polyhedraCenters: number[];
  polyhedraCutoff: number;
  polyhedraColor: string;
  polyhedraOpacity: number;
  background: string;
  lightIntensity: number;
  depthOpacity: DepthOpacityProfile;
}

export const DEFAULT_WORKSPACE: WorkspaceState = {
  structureVisible: true, cellVisible: true, cellColor: '#9d8bb4', cellWidth: 0.025, bondDistanceLimit: 0,
  repeats: [1, 1, 1], hiddenAtoms: [], atomOverrides: {}, groups: [],
  polyhedraVisible: true, polyhedraCenters: [], polyhedraCutoff: 2.8,
  polyhedraColor: '#aa8bdb', polyhedraOpacity: 0.3,
  background: '', lightIntensity: 1, depthOpacity: DEFAULT_DEPTH_OPACITY,
};

const hex = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
const bounded = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
export function normalizeWorkspace(value: unknown, atomCount = 2000): WorkspaceState {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const indices = (value: unknown) => Array.isArray(value)
    ? [...new Set(value.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < atomCount))] : [];
  const result: WorkspaceState = { ...DEFAULT_WORKSPACE, repeats: [1, 1, 1], hiddenAtoms: indices(input.hiddenAtoms),
    polyhedraCenters: indices(input.polyhedraCenters), groups: [], atomOverrides: {}, depthOpacity: normalizeDepthOpacity(input.depthOpacity) };
  for (const key of ['structureVisible', 'cellVisible', 'polyhedraVisible'] as const)
    if (typeof input[key] === 'boolean') result[key] = input[key];
  for (const key of ['cellColor', 'polyhedraColor', 'background'] as const)
    if (hex(input[key])) result[key] = input[key];
  if (Array.isArray(input.repeats) && input.repeats.length === 3)
    result.repeats = input.repeats.map(n => Math.round(bounded(n, 1, 1, 8))) as [number, number, number];
  result.cellWidth = bounded(input.cellWidth, .025, .005, .12);
  result.bondDistanceLimit = bounded(input.bondDistanceLimit, 0, 0, 10);
  result.polyhedraCutoff = bounded(input.polyhedraCutoff, 2.8, .5, 6);
  result.polyhedraOpacity = bounded(input.polyhedraOpacity, .3, .05, 1);
  result.lightIntensity = bounded(input.lightIntensity, 1, .3, 1.8);
  if (Array.isArray(input.groups)) for (const group of input.groups.slice(0, 100)) {
    if (group && typeof group.id === 'string' && typeof group.name === 'string')
      result.groups.push({ id: group.id.slice(0, 100), name: group.name.slice(0, 100), indices: indices(group.indices) });
  }
  if (input.atomOverrides && typeof input.atomOverrides === 'object') {
    for (const [key, value] of Object.entries(input.atomOverrides)) {
      if (!/^\d+$/.test(key) || Number(key) >= atomCount || !value || typeof value !== 'object') continue;
      const style = value as AtomStyle;
      result.atomOverrides[key] = { ...(hex(style.color) ? { color: style.color } : {}),
        ...(typeof style.scale === 'number' ? { scale: bounded(style.scale, 1, .4, 2) } : {}) };
    }
  }
  return result;
}

export function measureGeometry(atoms: Atom[], indices: number[]) {
  const points = indices.slice(-3).map(i => atoms[i]);
  if (points.some(point => !point) || points.length < 2) return;
  const distance = (a: Atom, b: Atom) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  if (points.length === 2) return { kind: 'distance' as const, distanceAngstrom: distance(points[0], points[1]) };
  const [a, b, c] = points;
  const distancesAngstrom = [distance(a, b), distance(b, c)];
  const denominator = distancesAngstrom[0] * distancesAngstrom[1];
  const dot = (a.x-b.x)*(c.x-b.x)+(a.y-b.y)*(c.y-b.y)+(a.z-b.z)*(c.z-b.z);
  const angleDegrees = denominator < 1e-12 ? null : Math.acos(Math.max(-1, Math.min(1, dot / denominator))) * 180 / Math.PI;
  return { kind: 'angle' as const, angleDegrees, distancesAngstrom };
}

export function measurement(atoms: Atom[], indices: number[]): string {
  const result = measureGeometry(atoms, indices);
  if (!result) return 'Select two atoms for distance; three for angle.';
  if (result.kind === 'distance') return `${result.distanceAngstrom.toFixed(3)} Å`;
  if (result.angleDegrees === null) return 'Angle undefined for coincident atoms';
  const [ab, bc] = result.distancesAngstrom;
  return `${result.angleDegrees.toFixed(2)}° · ${ab.toFixed(3)} / ${bc.toFixed(3)} Å`;
}

export function remapWorkspace(state: WorkspaceState, before: Atom[], after: Atom[]): WorkspaceState {
  const key = (a: Atom) => `${a.element}:${a.x.toFixed(6)},${a.y.toFixed(6)},${a.z.toFixed(6)}`;
  const next = new Map(after.map((atom, index) => [key(atom), index]));
  const map = (index: number) => before[index] ? next.get(key(before[index])) : undefined;
  const list = (indices: number[]) => indices.flatMap(index => { const i = map(index); return i === undefined ? [] : [i]; });
  return { ...state, hiddenAtoms: list(state.hiddenAtoms), polyhedraCenters: list(state.polyhedraCenters),
    groups: state.groups.map(group => ({ ...group, indices: list(group.indices) })),
    atomOverrides: Object.fromEntries(Object.entries(state.atomOverrides).flatMap(([index, style]) => {
      const i = map(Number(index)); return i === undefined ? [] : [[i, style]];
    })) };
}
