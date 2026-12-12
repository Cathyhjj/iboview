import { analyzeCoordination } from '../lib/coordination';
import { measureGeometry } from '../lib/workspace-state';
import type { Scene } from '../types';

const MAX_ROWS = 100;

export function atomIndex(scene: Scene, atomId: number): number {
  const count = scene.structure.atoms.length;
  if (!Number.isInteger(atomId) || atomId < 1 || atomId > count) {
    throw new Error(`Atom IDs must be integers from 1 to ${count}.`);
  }
  return atomId - 1;
}

function elementFilter(element?: string) {
  if (element === undefined) return '';
  if (typeof element !== 'string' || !/^[A-Za-z]{1,2}$/.test(element)) {
    throw new Error('Specify a one- or two-letter element symbol.');
  }
  return element[0].toUpperCase() + element.slice(1).toLowerCase();
}

export function listAtoms(scene: Scene, options: { offset?: number; limit?: number; element?: string } = {}) {
  const { offset = 0, limit = MAX_ROWS } = options;
  if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Offset must be a nonnegative integer.');
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_ROWS) {
    throw new Error(`Limit must be an integer from 1 to ${MAX_ROWS}.`);
  }
  const element = elementFilter(options.element);
  const atoms = [];
  let total = 0;
  for (const [index, atom] of scene.structure.atoms.entries()) {
    if (element && atom.element !== element) continue;
    if (total >= offset && atoms.length < limit) atoms.push({ id: index + 1, ...atom });
    total++;
  }
  const nextOffset = offset + atoms.length < total ? offset + atoms.length : null;
  return { coordinateUnit: 'Å', total, offset, nextOffset, atoms };
}

export function measureAtoms(scene: Scene, atomIds: number[]) {
  if (!Array.isArray(atomIds) || ![2, 3].includes(atomIds.length) || new Set(atomIds).size !== atomIds.length) {
    throw new Error('Specify two distinct atom IDs for a distance or three for an angle at the middle atom.');
  }
  const indices = atomIds.map(id => atomIndex(scene, id));
  const result = measureGeometry(scene.structure.atoms, indices);
  if (!result || result.angleDegrees === null) throw new Error('Angle undefined for coincident atoms.');
  return { atomIds, ...result };
}

export function getCoordination(scene: Scene, options: {
  centerId: number; radius: number; tolerance?: number; element?: string;
}) {
  const { centerId, radius, tolerance = 0.1 } = options;
  const center = atomIndex(scene, centerId);
  const element = elementFilter(options.element);
  const result = analyzeCoordination(scene.structure.atoms, center, radius, tolerance, scene.crystal, element);
  return {
    center: { id: centerId, ...result.center },
    distanceUnit: 'Å',
    radius,
    tolerance,
    element: element || null,
    periodic: result.periodic,
    cell: scene.crystal?.cell ?? null,
    neighborCount: result.neighbors.length,
    shellCount: result.shells.length,
    truncated: result.shells.length > MAX_ROWS,
    shells: result.shells.slice(0, MAX_ROWS).map(shell => ({ ...shell, id: shell.id + 1 })),
  };
}
