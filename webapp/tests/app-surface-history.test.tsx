// @vitest-environment happy-dom
import { act, createElement, forwardRef, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import { cameraKeyForStructure } from '../src/lib/camera-storage';
import { loadOrbitalSurfacePreferences, saveOrbitalSurfacePreferences } from '../src/lib/orbital-surface-storage';
import type { DisplaySettings, Scene } from '../src/types';

vi.mock('../src/components/NativeMoleculeViewer', () => ({
  MoleculeViewer: forwardRef(function TestViewer({ scene, settings, onStatus }: {
    scene?: Scene; settings: DisplaySettings; onStatus: (status: 'ready') => void;
  }, _ref) {
    useEffect(() => { if (scene) onStatus('ready'); }, [scene, onStatus]);
    return createElement('div', { 'data-testid': 'view', 'data-surface': settings.surface,
      'data-isovalue': settings.isovalue, 'data-kind': scene?.kind });
  }),
}));

vi.mock('../src/lib/saved-projects', async importOriginal => ({
  ...await importOriginal<typeof import('../src/lib/saved-projects')>(),
  savedProjectStore: { list: async () => [] },
}));

vi.mock('../src/lib/demos', async importOriginal => {
  const original = await importOriginal<typeof import('../src/lib/demos')>();
  const { parseCube } = await import('../src/lib/importers');
  const volume = parseCube('History fixture\nOne H atom\n1 0 0 0\n2 1 0 0\n2 0 1 0\n2 0 0 1\n1 0 0 0 0\n0 1 0 1 0 1 0 1\n');
  const orbital = { id: 'test', label: 'Test orbital', description: '', occupation: 2, cubeUrl: '', isovalue: .045 };
  return { ...original, createDemoLoader: () => async () => ({
    manifest: { id: 'benzene', name: 'History fixture', formula: 'H', xyzUrl: '', defaultOrbitalId: orbital.id,
      source: { file: 'fixture.xml', description: '' }, method: 'Test', grid: { spacingBohr: 1 }, orbitals: [orbital] },
    orbital, structure: volume, volume,
  }) };
});

const geometryKey = cameraKeyForStructure([{ element: 'H', x: 0, y: 0, z: 0 }]);
const otherKey = cameraKeyForStructure([{ element: 'C', x: 5, y: 0, z: 0 }]);
let root: Root;
let container: HTMLDivElement;

async function mount() {
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root.render(<App />); });
}

async function reload() {
  await act(async () => { root.unmount(); });
  container.remove();
  await mount();
}

async function click(label: string) {
  const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button, label).not.toBeNull();
  expect(button!.disabled, label).toBe(false);
  await act(async () => { button!.click(); });
}

function rendered() {
  const view = container.querySelector<HTMLElement>('[data-testid="view"]')!;
  return { surface: view.dataset.surface === 'true', isovalue: Number(view.dataset.isovalue) };
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  await mount();
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.unstubAllGlobals();
});

describe('surface history persistence through the App', () => {
  it('retains an undone visibility edit after remounting, without changing another geometry', async () => {
    const other = { isovalue: .078, surface: false };
    saveOrbitalSurfacePreferences(otherKey, other);
    await click('Hide orbital surface');
    expect(rendered().surface).toBe(false);
    await click('Undo appearance edit');
    expect(rendered().surface).toBe(true);
    await reload();
    expect(rendered().surface).toBe(true);
    expect(loadOrbitalSurfacePreferences(otherKey)).toEqual(other);
  });

  it('retains a redone visibility edit after remounting', async () => {
    await click('Hide orbital surface');
    await click('Undo appearance edit');
    await click('Redo appearance edit');
    await reload();
    expect(rendered().surface).toBe(false);
  });

  it('persists isovalue undo and redo, not just the visibility toggle', async () => {
    const original = rendered();
    const input = container.querySelector<HTMLInputElement>('#isovalue')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '0.073');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(rendered().isovalue).toBe(.073);
    await click('Undo appearance edit');
    expect(loadOrbitalSurfacePreferences(geometryKey)).toEqual(original);
    await click('Redo appearance edit');
    await reload();
    expect(rendered().isovalue).toBe(.073);
  });

  it('does not replace stored surface settings when undoing edits to an XYZ-only scene', async () => {
    await click('Hide orbital surface');
    const stored = loadOrbitalSurfacePreferences(geometryKey);
    const input = container.querySelector<HTMLInputElement>('input[aria-label="Open molecular file or project"]')!;
    await act(async () => {
      Object.defineProperty(input, 'files', { configurable: true, value: [new File(['1\nSame geometry\nH 0 0 0\n'], 'atom.xyz')] });
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(container.querySelector<HTMLElement>('[data-testid="view"]')!.dataset.kind).toBe('xyz');
    const hydrogenToggle = [...container.querySelectorAll<HTMLButtonElement>('button[role="switch"]')]
      .find(button => button.textContent?.includes('Hydrogens'))!;
    await act(async () => { hydrogenToggle.click(); });
    await click('Undo appearance edit');
    expect(loadOrbitalSurfacePreferences(geometryKey)).toEqual(stored);
  });
});
