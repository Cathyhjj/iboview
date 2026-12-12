import type { Atom } from './importers';

export interface AtomStyle { color?: string; scale?: number }
export interface WorkspaceState { atomOverrides: Record<string, AtomStyle> }
export const DEFAULT_WORKSPACE: WorkspaceState = { atomOverrides: {} };
export function normalizeWorkspace(value: unknown, atomCount = 2000): WorkspaceState {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const result: WorkspaceState = { atomOverrides: {} };
  if (input.atomOverrides && typeof input.atomOverrides === 'object') {
    for (const [key, value] of Object.entries(input.atomOverrides)) {
      if (!/^\d+$/.test(key) || Number(key) >= atomCount || !value || typeof value !== 'object') continue;
      const { color, scale } = value as AtomStyle;
      if (typeof color === 'string' && /^#[\da-f]{6}$/i.test(color)) result.atomOverrides[key] = { color };
      if (typeof scale === 'number' && Number.isFinite(scale))
        result.atomOverrides[key] = { ...result.atomOverrides[key], scale: Math.max(.4, Math.min(2, scale)) };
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
