import { flushSync } from 'react-dom';
import { commands } from '../../mcp/tools.mjs';
import type { ViewerHandle } from '../components/NativeMoleculeViewer';
import type { CameraState } from '../lib/camera-state';
import type { OrbitalColors } from '../lib/orbital-colors';
import type { WorkspaceState } from '../lib/workspace-state';
import type { DemoManifest, DisplaySettings, Scene } from '../types';
import { atomIndex, getCoordination, listAtoms, measureAtoms } from './structure';

type Mode = 'select' | 'measure' | 'rotate';
type LoadGuard = () => boolean;
type Method = keyof typeof commands;
type Params<K extends Method> = ReturnType<typeof commands[K]['parse']>;
type Command = { [K in Method]: { method: K; params: Params<K> } }[Method];
type Projection = NonNullable<Params<'set_view'>['projection']>;
type McpViewer = Pick<ViewerHandle, 'orient' | 'zoom' | 'exportPNG'> & {
  getCameraState: () => (CameraState & { projection?: Projection }) | undefined;
  setProjection?: (projection: Projection) => void;
};
type McpWorkspace = Pick<WorkspaceState, 'atomOverrides'> & {
  hiddenAtoms?: number[];
  background?: string;
  structureVisible?: boolean;
  cellVisible?: boolean;
  repeats?: [number, number, number];
};

export interface ViewerContext {
  scene?: Scene;
  manifest?: DemoManifest;
  viewer: { current: McpViewer | null };
  workspace: McpWorkspace;
  settings: DisplaySettings;
  colors: OrbitalColors;
  theme: 'light' | 'dark';
  renderQuality: string;
  interactionMode: Mode;
  selectedAtoms: number[];
  isoMin: number;
  isoMax: number;
  busy: boolean;
  sceneRequest: number;
  renderStatus: 'loading' | 'ready' | 'error';
  renderError: string;
  error: string;
  changeSettings: (patch: Partial<DisplaySettings>) => void;
  changeWorkspace: (patch: Partial<McpWorkspace>) => void;
  setColors: (colors: OrbitalColors) => void;
  setTheme: (theme: 'light' | 'dark') => void;
  selectAtoms: (indices: number[]) => void;
  setInteractionMode: (mode: 'select' | 'rotate') => void;
  setMeasureMode?: () => void;
  setFrame: (index: number) => void;
  loadExample: (id: string, canApply: LoadGuard) => Promise<void>;
  loadStructure: (file: File, canApply: LoadGuard) => Promise<void>;
  setOrbital: (exampleId: string, orbitalId: string, canApply: LoadGuard) => Promise<void>;
}

export function createStateReader() {
  let lastScene: Scene | undefined, lastSignature = '', revision = '';
  return (ctx: ViewerContext) => {
    const { scene, manifest, selectedAtoms, settings, workspace, interactionMode, renderQuality, theme } = ctx;
    const camera = ctx.viewer.current?.getCameraState();
    // Continuous rotation changes the quaternion every frame, even without a user edit.
    const signature = JSON.stringify([settings, ctx.colors, workspace, selectedAtoms, interactionMode, renderQuality, theme,
      settings.spinning ? { ...camera, rotation: undefined } : camera]);
    if (lastScene !== scene || lastSignature !== signature) {
      lastScene = scene;
      lastSignature = signature;
      revision = crypto.randomUUID();
    }
    const { style, labels, hydrogens, bonds, atomScale, bondScale, atomMaterial, spinning } = settings;
    const { surface, isovalue, opacity, material, positiveColor, negativeColor } = settings;
    return {
      revision, busy: ctx.busy, renderStatus: ctx.renderStatus, renderError: ctx.renderError || undefined,
      capabilities: {
        projection: !!ctx.viewer.current?.setProjection, measureMode: !!ctx.setMeasureMode,
        hidden: Array.isArray(workspace.hiddenAtoms), background: workspace.background !== undefined,
        structureVisible: workspace.structureVisible !== undefined, cellVisible: !!scene?.crystal && workspace.cellVisible !== undefined,
      },
      scene: scene && {
        name: scene.name, kind: scene.kind, formula: scene.formula, atomCount: scene.structure.atoms.length,
        crystal: scene.crystal && { cellAngstrom: scene.crystal.cell, repeats: workspace.repeats, cellVisible: workspace.cellVisible },
        trajectory: scene.trajectory && { frame: (scene.trajectoryFrame ?? 0) + 1, frameCount: scene.trajectory.frames.length },
      },
      exampleId: manifest?.id,
      orbitals: manifest?.orbitals.map(({ id, label, occupation }) => ({ id, label, occupation })),
      field: scene?.volume && {
        orbitalId: scene.orbital?.id, isovalue, isovalueRange: [ctx.isoMin, ctx.isoMax],
        units: scene.kind === 'demo' ? 'bohr^(-3/2)' : 'unspecified', dimensions: scene.volume.dimensions,
        surface, opacity, material, positiveColor, negativeColor,
      },
      appearance: { theme, background: workspace.background || null, renderQuality, structureVisible: workspace.structureVisible,
        style, labels, hydrogens, bonds, atomScale, bondScale, atomMaterial },
      interactionMode, selectedAtomIds: selectedAtoms.map(i => i + 1),
      camera: camera && { ...camera, projection: camera.projection ?? 'orthographic', spinning },
    };
  };
}

function changeAppearance(ctx: ViewerContext, params: Params<'set_appearance'>) {
  const { expectedRevision, theme, positiveColor, negativeColor, background, structureVisible, cellVisible, ...settings } = params;
  const { isovalue, surface, opacity, material } = settings;
  if (!ctx.scene?.volume && [surface, isovalue, material, opacity, positiveColor, negativeColor].some(v => v !== undefined)) {
    throw new Error('This structure has no orbital or scalar field.');
  }
  if (isovalue !== undefined && (isovalue < ctx.isoMin || isovalue > ctx.isoMax)) {
    throw new Error(`Isovalue must be in [${ctx.isoMin}, ${ctx.isoMax}].`);
  }
  if (theme) ctx.setTheme(theme);
  if (positiveColor || negativeColor) ctx.setColors({ ...ctx.colors, palette: 'custom',
    positiveColor: positiveColor ?? ctx.settings.positiveColor, negativeColor: negativeColor ?? ctx.settings.negativeColor });
  const patch: Partial<McpWorkspace> = {};
  if (structureVisible !== undefined) patch.structureVisible = structureVisible;
  if (cellVisible !== undefined) patch.cellVisible = cellVisible;
  if (background !== undefined) patch.background = background ?? '';
  if (Object.keys(patch).length) ctx.changeWorkspace(patch);
  if (Object.keys(settings).length) ctx.changeSettings(settings);
}

function indicesFor(scene: Scene, ids: number[]) {
  if (new Set(ids).size !== ids.length) throw new Error('Supply distinct atom IDs.');
  return ids.map(id => atomIndex(scene, id));
}

function applyEdit(ctx: ViewerContext, scene: Scene, command: Command, canApply: LoadGuard) {
  switch (command.method) {
    case 'load_example':
      return ctx.loadExample(command.params.example, canApply);
    case 'load_structure': {
      const { text, format } = command.params;
      return ctx.loadStructure(new File([text], 'MCP.' + format, { type: 'text/plain' }), canApply);
    }
    case 'set_orbital': {
      const { orbitalId } = command.params;
      if (!ctx.manifest?.orbitals.some(o => o.id === orbitalId)) throw new Error('Choose an orbital ID listed by get_state.');
      return ctx.setOrbital(ctx.manifest.id, orbitalId, canApply);
    }
    case 'set_frame': {
      const { frame } = command.params;
      if (!scene.trajectory || frame > scene.trajectory.frames.length) throw new Error('Choose an available trajectory frame.');
      ctx.setFrame(frame - 1);
      break;
    }
    case 'select_atoms': {
      const { atomIds, mode = 'select' } = command.params;
      if (mode === 'measure') measureAtoms(scene, atomIds);
      ctx.selectAtoms(indicesFor(scene, atomIds));
      if (mode === 'measure') ctx.setMeasureMode?.();
      else ctx.setInteractionMode(mode);
      if (mode !== 'rotate' && ctx.settings.spinning) ctx.changeSettings({ spinning: false });
      break;
    }
    case 'style_atoms': {
      const { atomIds, color, scale, hidden } = command.params;
      if (color === undefined && scale === undefined && hidden === undefined) throw new Error('Specify color, scale or hidden.');
      const atomOverrides = { ...ctx.workspace.atomOverrides };
      const hiddenAtoms = new Set(ctx.workspace.hiddenAtoms);
      for (const index of indicesFor(scene, atomIds)) {
        const style = { ...atomOverrides[index] };
        if (color === null) delete style.color;
        else if (color !== undefined) style.color = color;
        if (scale === null) delete style.scale;
        else if (scale !== undefined) style.scale = scale;
        if (Object.keys(style).length) atomOverrides[index] = style;
        else delete atomOverrides[index];
        if (hidden) hiddenAtoms.add(index);
        else if (hidden === false) hiddenAtoms.delete(index);
      }
      ctx.changeWorkspace(hidden === undefined ? { atomOverrides } : { atomOverrides, hiddenAtoms: [...hiddenAtoms] });
      break;
    }
    case 'set_view': {
      const { orientation, projection, zoomFactor, spinning } = command.params;
      const viewer = ctx.viewer.current;
      if (!viewer?.getCameraState()) throw new Error('The camera is unavailable.');
      if (projection) viewer.setProjection?.(projection);
      if (orientation) viewer.orient(orientation);
      if (zoomFactor) viewer.zoom(zoomFactor);
      if (orientation || spinning !== undefined) ctx.changeSettings({ spinning: spinning ?? false });
      break;
    }
    case 'set_appearance':
      changeAppearance(ctx, command.params);
      break;
  }
}

export function createDispatcher(current: () => ViewerContext, settled: () => Promise<void>, signal: AbortSignal) {
  const readState = createStateReader();
  return async (method: string, params: unknown, expiresAt = Infinity) => {
    const canApply = () => !signal.aborted && Date.now() < expiresAt;
    if (!canApply()) throw new Error('The IboView command expired.');
    if (!Object.hasOwn(commands, method)) throw new Error('Unknown IboView command.');
    const command = { method, params: commands[method as Method].parse(params) } as Command;
    const ctx = current(), state = readState(ctx), scene = ctx.scene;
    const { revision } = state;
    if (command.method === 'get_state') return state;
    if (!scene || ctx.busy) throw new Error('Wait for the current structure to finish loading.');
    switch (command.method) {
      case 'list_atoms': {
        const page = listAtoms(scene, command.params);
        const hidden = new Set(ctx.workspace.hiddenAtoms);
        return { revision, ...page, atoms: page.atoms.map(atom => ({ ...atom,
          hidden: hidden.has(atom.id - 1), override: ctx.workspace.atomOverrides[atom.id - 1] })) };
      }
      case 'measure': return { revision, ...measureAtoms(scene, command.params.atomIds) };
      case 'coordination': return { revision, ...getCoordination(scene, command.params) };
      case 'preview': {
        if (ctx.renderStatus !== 'ready') throw new Error(ctx.renderError || 'Wait for the view to finish rendering.');
        const png = ctx.viewer.current?.exportPNG({ scale: 1, transparentBackground: command.params.transparentBackground ?? false });
        if (!png?.startsWith('data:image/png;base64,')) throw new Error('Unable to render a PNG.');
        if (png.length > 9 * 1024 * 1024) throw new Error('PNG too large. Reduce the viewport size and retry.');
        return { revision, png: png.split(',')[1] };
      }
    }
    if (command.params.expectedRevision !== revision) throw new Error('The view changed. Read get_state before editing again.');
    if (ctx.renderStatus !== 'ready' || document.querySelector('dialog[open]')) {
      throw new Error(ctx.renderError || 'Wait for rendering and close any open dialogs before editing.');
    }
    if (Object.keys(command.params).length === 1) throw new Error('Supply at least one change.');
    for (const [option, supported] of Object.entries(state.capabilities)) {
      const requested = option === 'measureMode'
        ? command.method === 'select_atoms' && command.params.mode === 'measure'
        : Object.hasOwn(command.params, option);
      if (requested && !supported) throw new Error(`${option} is unavailable in this view. Check get_state.capabilities.`);
    }
    const loading = ['load_example', 'load_structure', 'set_orbital'].includes(method);
    await flushSync(() => applyEdit(ctx, scene, command, canApply));
    if (!canApply()) throw new Error('The IboView command expired. Check get_state.');
    await settled();
    const next = current();
    if (next.sceneRequest !== ctx.sceneRequest + (loading ? 1 : 0)) {
      throw new Error('Another load interrupted this command. Check get_state.');
    }
    if (next.renderStatus === 'error') throw new Error(next.renderError || 'Unable to render the change. Check get_state.');
    if (loading && (next.error || next.scene === scene)) {
      throw new Error(next.error || 'The requested scene did not load. Check get_state.');
    }
    return readState(next);
  };
}
