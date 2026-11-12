// @vitest-environment happy-dom
import { act, createElement, forwardRef, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import type { WorkspaceState } from '../src/lib/workspace-state';
import type { DisplaySettings, Scene } from '../src/types';

vi.mock('../src/components/NativeMoleculeViewer', () => ({
  MoleculeViewer: forwardRef(function TestViewer({ scene, settings, workspace, selectedAtoms, onAtomPick, onStatus }: {
    scene?: Scene; settings: DisplaySettings; workspace: WorkspaceState; selectedAtoms: number[];
    onAtomPick: (index: number, additive: boolean) => void; onStatus: (status: 'ready') => void;
  }, _ref) {
    useEffect(() => { if (scene) onStatus('ready'); }, [scene, onStatus]);
    return createElement('div', { 'data-testid': 'view', 'data-settings': JSON.stringify(settings),
      'data-overrides': JSON.stringify(workspace.atomOverrides), 'data-selected': JSON.stringify(selectedAtoms) },
    scene?.structure.atoms.map((_atom, index) => createElement('button', {
      key: index, 'aria-label': `Pick atom ${index + 1}`, onClick: () => onAtomPick(index, false),
    }, `Atom ${index + 1}`)));
  }),
}));

vi.mock('../src/lib/saved-projects', async importOriginal => ({
  ...await importOriginal<typeof import('../src/lib/saved-projects')>(),
  savedProjectStore: { list: async () => [] },
}));

vi.mock('../src/lib/demos', async importOriginal => {
  const original = await importOriginal<typeof import('../src/lib/demos')>();
  const { parseCube } = await import('../src/lib/importers');
  const volume = parseCube('Selection fixture\nThree C atoms\n3 0 0 0\n2 1 0 0\n2 0 1 0\n2 0 0 1\n6 0 0 0 0\n6 0 2 0 0\n6 0 4 0 0\n0 1 0 1 0 1 0 1\n');
  const orbital = { id: 'test', label: 'Test orbital', description: '', occupation: 2, cubeUrl: '', isovalue: .045 };
  return { ...original, createDemoLoader: () => async () => ({
    manifest: { id: 'benzene', name: 'Selection fixture', formula: 'C3', xyzUrl: '', defaultOrbitalId: orbital.id,
      source: { file: 'fixture.xml', description: '' }, method: 'Test', grid: { spacingBohr: 1 }, orbitals: [orbital] },
    orbital, structure: volume, volume,
  }) };
});

let root: Root;
let container: HTMLDivElement;

async function click(label: string) {
  const button = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  expect(button, label).not.toBeNull();
  expect(button!.disabled, label).toBe(false);
  await act(async () => { button!.click(); });
}

async function edit(label: string, value: string) {
  const input = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  expect(input, label).not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    input!.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

function rendered() {
  const view = container.querySelector<HTMLElement>('[data-testid="view"]')!;
  return {
    overrides: JSON.parse(view.dataset.overrides!) as WorkspaceState['atomOverrides'],
    settings: JSON.parse(view.dataset.settings!) as DisplaySettings,
    selected: JSON.parse(view.dataset.selected!) as number[],
  };
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  localStorage.clear();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root.render(<App />); });
});

afterEach(async () => {
  await act(async () => { root.unmount(); });
  container.remove();
  vi.unstubAllGlobals();
});

describe('selected atom appearance through the App', () => {
  it('opens the local editor from a picked atom and keeps edits isolated through undo, redo and reselection', async () => {
    const structureSettings = rendered().settings;
    expect(container.querySelector('[aria-label="Selected atom appearance"]')).toBeNull();

    await click('Pick atom 1');
    expect(rendered().selected).toEqual([0]);
    expect(container.querySelector('#object-inspector')!.hasAttribute('hidden')).toBe(false);
    expect(container.querySelector('[aria-label="Selected atom appearance"]')!.textContent).toContain('C1');
    await edit('Selected atom color', '#2255aa');
    await edit('Selected atom size multiplier', '1.5');
    expect(rendered().overrides).toEqual({ 0: { color: '#2255aa', scale: 1.5 } });
    expect(rendered().settings).toEqual(structureSettings);

    await click('Undo appearance edit');
    expect(rendered().overrides).toEqual({ 0: { color: '#2255aa' } });
    expect(container.querySelector<HTMLInputElement>('[aria-label="Selected atom size multiplier"]')!.value).toBe('1');
    await click('Redo appearance edit');
    expect(rendered().overrides).toEqual({ 0: { color: '#2255aa', scale: 1.5 } });

    await click('Pick atom 2');
    expect(container.querySelector('[aria-label="Selected atom appearance"]')!.textContent).toContain('C2');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Selected atom size multiplier"]')!.value).toBe('1');
    await edit('Selected atom color', '#dd7722');
    expect(rendered().overrides).toEqual({ 0: { color: '#2255aa', scale: 1.5 }, 1: { color: '#dd7722' } });

    await click('Pick atom 1');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Selected atom color"]')!.value).toBe('#2255aa');
    expect(container.querySelector<HTMLInputElement>('[aria-label="Selected atom size multiplier"]')!.value).toBe('1.5');
    expect(rendered().overrides[2]).toBeUndefined();
    expect(rendered().settings).toEqual(structureSettings);
  });
});
