// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import type { CameraState } from '../src/lib/camera-state';
import { DEFAULT_DISPLAY_PREFERENCES } from '../src/lib/display-preferences';
import { parseXYZ } from '../src/lib/importers';
import { DEFAULT_MOLECULE_APPEARANCE } from '../src/lib/molecule-appearance';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from '../src/lib/orbital-colors';
import { createDispatcher, type ViewerContext } from '../src/mcp/commands';

function viewer() {
  const camera: CameraState = {
    rotation: [0, 0, 0, 1], center: [0, 0, 0], pan: [0, 0], halfHeight: 5, fittedHalfHeight: 5, cameraDistance: 20,
  };
  const exportPNG = vi.fn();
  const ctx: ViewerContext = {
    scene: { kind: 'xyz', key: 'test', name: 'Test', fileName: 'test.xyz', formula: 'H2O',
      structure: parseXYZ('3\nprivate comment\nO 0 0 0\nH 1 0 0\nH 0 1 0\n') },
    viewer: { current: {
      getCameraState: () => camera, exportPNG, orient: vi.fn(), zoom: vi.fn(), setProjection: vi.fn(),
    } },
    settings: {
      ...DEFAULT_MOLECULE_APPEARANCE, ...DEFAULT_DISPLAY_PREFERENCES, ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS),
      isovalue: 0.045, surface: true, spinning: false,
    },
    colors: { ...DEFAULT_ORBITAL_COLORS }, theme: 'light', renderQuality: 'fast',
    workspace: {
      atomOverrides: {}, hiddenAtoms: [], background: '', structureVisible: true, cellVisible: true, repeats: [1, 1, 1],
    },
    busy: false, sceneRequest: 1, renderStatus: 'ready', error: '', renderError: '', isoMin: 0.015, isoMax: 0.12,
    selectedAtoms: [], interactionMode: 'rotate',
    changeSettings: patch => { ctx.settings = { ...ctx.settings, ...patch }; },
    changeWorkspace: patch => { ctx.workspace = { ...ctx.workspace, ...patch }; },
    setTheme: theme => { ctx.theme = theme; },
    selectAtoms: indices => { ctx.selectedAtoms = indices; },
    setInteractionMode: mode => { ctx.interactionMode = mode; },
    setMeasureMode: () => { ctx.interactionMode = 'measure'; },
    setColors: vi.fn(), setFrame: vi.fn(), loadExample: vi.fn(), loadStructure: vi.fn(), setOrbital: vi.fn(),
  };
  const settled = vi.fn(async () => {});
  const dispatch = createDispatcher(() => ctx, settled, new AbortController().signal);
  return { ctx, camera, exportPNG, settled, dispatch, state: () => dispatch('get_state', {}) };
}

describe('MCP commands in a connected tab', () => {
  it('keeps public atom IDs one-based and accepts the revision returned by the previous edit', async () => {
    const { ctx, dispatch, state } = viewer();
    ctx.settings.spinning = true;
    const initial = await state();
    expect(JSON.stringify(initial)).not.toContain('private comment');
    expect(initial).toMatchObject({ capabilities: {
      measureMode: true, projection: true, hidden: true, background: true, cellVisible: false, structureVisible: true,
    } });
    const selection = await dispatch('select_atoms', {
      expectedRevision: initial.revision, mode: 'measure', atomIds: [3, 1, 2],
    });
    expect(ctx.selectedAtoms).toEqual([2, 0, 1]);
    expect(selection).toMatchObject({ selectedAtomIds: [3, 1, 2], interactionMode: 'measure', camera: { spinning: false } });
    expect(selection.revision).not.toBe(initial.revision);
    const edit = await dispatch('set_appearance', {
      expectedRevision: selection.revision, theme: 'dark', background: '#102030', style: 'wireframe',
    });
    expect(edit).toMatchObject({ appearance: { theme: 'dark', background: '#102030', style: 'wireframe' } });
    expect(edit.revision).not.toBe(selection.revision);
    expect(await state()).toEqual(edit);
  });

  it('rejects mixed edits atomically when optional viewer controls are unavailable', async () => {
    const { ctx, dispatch, state, settled } = viewer();
    ctx.scene = { ...ctx.scene!, kind: 'crystal', crystal: {
      format: 'poscar', source: '', atoms: ctx.scene!.structure.atoms, cell: [[4, 0, 0], [0, 4, 0], [0, 0, 4]],
    } };
    expect(await state()).toMatchObject({ capabilities: { cellVisible: true } });
    ctx.workspace = { atomOverrides: {} };
    delete ctx.setMeasureMode;
    delete ctx.viewer.current!.setProjection;
    const initial = await state();
    expect(initial).toMatchObject({ capabilities: {
      measureMode: false, projection: false, hidden: false, background: false, cellVisible: false, structureVisible: false,
    } });
    for (const [method, params] of [
      ['select_atoms', { atomIds: [1, 2], mode: 'measure' }],
      ['set_view', { projection: 'perspective', orientation: 'top' }],
      ['style_atoms', { atomIds: [1], color: '#123456', hidden: true }],
      ['set_appearance', { theme: 'dark', background: '#123456' }],
      ['set_appearance', { theme: 'dark', structureVisible: false }],
      ['set_appearance', { theme: 'dark', cellVisible: false }],
    ] as const) {
      await expect(dispatch(method, { ...params, expectedRevision: initial.revision })).rejects.toThrow();
      expect(await state()).toEqual(initial);
    }
    expect(ctx.viewer.current!.orient).not.toHaveBeenCalled();
    expect(ctx.workspace).toEqual({ atomOverrides: {} });
    expect(settled).not.toHaveBeenCalled();
  });

  it('rejects stale edits after scene, selection and paused camera changes', async () => {
    const { ctx, camera, dispatch, state, settled } = viewer();
    for (const change of [
      () => { ctx.scene = { ...ctx.scene! }; },
      () => { ctx.selectedAtoms = [1]; },
      () => { camera.rotation = [1, 0, 0, 0]; },
    ]) {
      const expectedRevision = (await state()).revision;
      change();
      await expect(dispatch('set_appearance', { expectedRevision, theme: 'dark' })).rejects.toThrow(/view changed/i);
    }
    expect(ctx.theme).toBe('light');
    expect(settled).not.toHaveBeenCalled();
    ctx.settings.spinning = true;
    const spinning = await state();
    camera.rotation = [0, 1, 0, 0];
    expect((await state()).revision).toBe(spinning.revision);
  });

  it('rejects unknown methods, extra keys and invalid edits before applying any changes', async () => {
    const { dispatch, state, settled } = viewer();
    const initial = await state();
    const expectedRevision = initial.revision;
    await expect(dispatch('constructor', {})).rejects.toThrow(/unknown/i);
    await expect(dispatch('set_appearance', { expectedRevision, theme: 'dark', typo: 1 })).rejects.toThrow(/typo/);
    await expect(dispatch('set_appearance', { expectedRevision, theme: 'dark', surface: true })).rejects.toThrow(/field/);
    await expect(dispatch('style_atoms', { expectedRevision, atomIds: [1, 4], hidden: true })).rejects.toThrow(/IDs/);
    await expect(dispatch('select_atoms', { expectedRevision, atomIds: [1, 1] })).rejects.toThrow(/distinct/);
    expect(await state()).toEqual(initial);
    expect(settled).not.toHaveBeenCalled();
  });

  it('reports rendering failures without attempting a preview or blocking structural queries', async () => {
    const { ctx, dispatch, exportPNG } = viewer();
    ctx.renderStatus = 'error';
    ctx.renderError = 'WebGL unavailable';
    await expect(dispatch('preview', {})).rejects.toThrow('WebGL unavailable');
    expect(exportPNG).not.toHaveBeenCalled();
    expect(await dispatch('measure', { atomIds: [2, 1, 3] })).toMatchObject({ angleDegrees: 90 });
  });

  it('rejects an expired command before execution and invalidates a pending load on expiry', async () => {
    const { ctx, dispatch, state } = viewer();
    const edit = { expectedRevision: (await state()).revision, example: 'benzene' };
    await expect(dispatch('load_example', edit, Date.now() - 1)).rejects.toThrow(/expired/);
    expect(ctx.loadExample).not.toHaveBeenCalled();
    const deadline = Date.now() + 30000;
    const now = vi.spyOn(Date, 'now');
    try {
      ctx.loadExample = async (_, canApply) => {
        expect(canApply()).toBe(true);
        now.mockReturnValue(deadline);
        expect(canApply()).toBe(false);
      };
      await expect(dispatch('load_example', edit, deadline)).rejects.toThrow(/expired/);
    } finally { now.mockRestore(); }
  });

  it('reports a superseding load instead of claiming the user’s new scene as the requested result', async () => {
    const { ctx, settled } = viewer();
    let latest = ctx;
    const dispatch = createDispatcher(() => latest, settled, new AbortController().signal);
    const { revision } = await dispatch('get_state', {});
    ctx.loadExample = async () => {
      latest = { ...ctx, scene: { ...ctx.scene!, key: 'manual' }, sceneRequest: ctx.sceneRequest + 2 };
    };
    await expect(dispatch('load_example', { expectedRevision: revision, example: 'nacl' })).rejects.toThrow(/interrupted/);
  });
});
