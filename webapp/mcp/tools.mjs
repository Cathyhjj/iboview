import { z } from 'zod';

const edit = { expectedRevision: z.uuid().describe('Use revision from get_state or the last successful change in this session.') };
const atomId = z.int().min(1).max(1999).describe('One-based atom ID from list_atoms.');
const element = z.string().regex(/^[A-Za-z]{1,2}$/).optional();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const finish = z.enum(['shiny', 'soft', 'extra']);
const flag = z.boolean().optional();

// The stdio adapter adds sessionId. The tab validates the same command after routing.
export const commands = {
  get_state: z.strictObject({}),
  list_atoms: z.strictObject({
    offset: z.int().nonnegative().optional(), limit: z.int().min(1).max(100).optional(), element,
  }),
  measure: z.strictObject({ atomIds: z.array(atomId).min(2).max(3) }),
  coordination: z.strictObject({
    centerId: atomId, radius: z.number().positive().max(12), tolerance: z.number().min(0).max(1).optional(), element,
  }),
  preview: z.strictObject({ transparentBackground: flag }),
  load_example: z.strictObject({
    ...edit, example: z.enum(['benzene', 'feco3no', 're2me8', 'sn2-intermediate', 'nacl', 'water-bending']),
  }),
  load_structure: z.strictObject({
    ...edit, format: z.enum(['xyz', 'cif', 'poscar', 'cube']), text: z.string().min(1).max(131072),
  }),
  set_orbital: z.strictObject({ ...edit, orbitalId: z.string().min(1).max(200) }),
  set_frame: z.strictObject({ ...edit, frame: z.int().min(1).max(1000) }),
  select_atoms: z.strictObject({
    ...edit, atomIds: z.array(atomId).max(1999), mode: z.enum(['select', 'measure', 'rotate']).optional(),
  }),
  style_atoms: z.strictObject({
    ...edit, atomIds: z.array(atomId).min(1).max(1999),
    color: color.nullable().optional(), scale: z.number().min(.4).max(2).nullable().optional(), hidden: flag,
  }),
  set_view: z.strictObject({
    ...edit, orientation: z.enum(['default', 'top', 'side']).optional(),
    projection: z.enum(['orthographic', 'perspective']).optional(),
    zoomFactor: z.number().min(.1).max(10).optional(), spinning: flag,
  }),
  set_appearance: z.strictObject({
    ...edit, theme: z.enum(['light', 'dark']).optional(), background: color.nullable().optional(),
    style: z.enum(['ball-stick', 'stick', 'space-fill', 'wireframe', 'spheres']).optional(),
    labels: flag, hydrogens: flag, bonds: flag, atomMaterial: finish.optional(),
    atomScale: z.number().min(.4).max(2).optional(), bondScale: z.number().min(.25).max(2).optional(),
    structureVisible: flag, cellVisible: flag, surface: flag,
    isovalue: z.number().positive().optional(), opacity: z.number().min(.2).max(1).optional(),
    material: finish.optional(), positiveColor: color.optional(), negativeColor: color.optional(),
  }),
};
