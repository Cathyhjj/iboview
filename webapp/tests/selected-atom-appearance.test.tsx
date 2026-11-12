// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalAppearance } from '../src/components/StructureTools';
import { normalizeMoleculeAppearance, type MoleculeAppearance } from '../src/lib/molecule-appearance';
import { normalizeWorkspace, type WorkspaceState } from '../src/lib/workspace-state';

const atoms = [
  { element: 'N', x: 0, y: 0, z: 0 },
  { element: 'N', x: 1, y: 0, z: 0 },
  { element: 'O', x: 0, y: 1, z: 0 },
];
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function mount(selected: number[], overrides: WorkspaceState['atomOverrides'] = {}, appearance: Partial<MoleculeAppearance> = {}) {
  let workspace = normalizeWorkspace({ atomOverrides: overrides }, atoms.length);
  const settings = normalizeMoleculeAppearance(appearance);
  const onWorkspace = vi.fn((patch: Partial<WorkspaceState>) => {
    workspace = normalizeWorkspace({ ...workspace, ...patch }, atoms.length);
    render();
  });
  function render() {
    root.render(<LocalAppearance atoms={atoms} settings={settings} selected={selected} workspace={workspace}
      onWorkspace={onWorkspace} onClear={() => {}} />);
  }
  await act(async () => render());
  return { workspace: () => workspace, onWorkspace };
}

function input(label: string): HTMLInputElement {
  const element = container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  expect(element, label).not.toBeNull();
  return element!;
}

async function change(label: string, value: string) {
  const element = input(label);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function click(label: string) {
  const button = [...container.querySelectorAll('button')].find(item => item.textContent === label);
  expect(button, label).toBeDefined();
  expect(button!.disabled, label).toBe(false);
  await act(async () => button!.click());
}

describe('selected atom appearance', () => {
  it('shows the selected atom identity and inherited element color without creating an override', async () => {
    const view = await mount([1], {}, { elementColors: { N: '#123456' } });
    expect(container.textContent).toContain('N2');
    expect(input('Selected atom color').value).toBe('#123456');
    expect(input('Selected atom size').value).toBe('1');
    expect(view.onWorkspace).not.toHaveBeenCalled();
    expect(view.workspace().atomOverrides).toEqual({});
  });

  it('changes only the selected atom, even when another atom is the same element', async () => {
    const view = await mount([1], { 0: { color: '#445566', scale: 1.5 }, 1: { scale: .75 } });
    await change('Selected atom color', '#00ff00');
    expect(view.workspace().atomOverrides).toEqual({
      0: { color: '#445566', scale: 1.5 }, 1: { color: '#00ff00', scale: .75 },
    });
    await change('Selected atom size', '1.25');
    expect(view.workspace().atomOverrides).toEqual({
      0: { color: '#445566', scale: 1.5 }, 1: { color: '#00ff00', scale: 1.25 },
    });
  });

  it('supports exact numeric sizing without changing color or unselected atoms', async () => {
    const view = await mount([1], { 0: { scale: .5 }, 1: { color: '#abcdef' } });
    await change('Selected atom size multiplier', '1.35');
    expect(input('Selected atom size').value).toBe('1.35');
    expect(view.workspace().atomOverrides).toEqual({
      0: { scale: .5 }, 1: { color: '#abcdef', scale: 1.35 },
    });
  });

  it('allows intermediate keyboard input when entering a decimal size', async () => {
    const view = await mount([1], { 1: { color: '#abcdef', scale: 1.35 } });
    await change('Selected atom size multiplier', '');
    expect(input('Selected atom size multiplier').value).toBe('');
    await change('Selected atom size multiplier', '0');
    expect(input('Selected atom size multiplier').value).toBe('0');
    await change('Selected atom size multiplier', '0.');
    expect(view.workspace().atomOverrides[1]).toEqual({ color: '#abcdef', scale: 1.35 });
    await change('Selected atom size multiplier', '0.5');
    expect(input('Selected atom size multiplier').value).toBe('0.5');
    expect(input('Selected atom size').value).toBe('0.5');
    expect(view.workspace().atomOverrides[1]).toEqual({ color: '#abcdef', scale: .5 });
  });

  it('discards an out-of-range numeric draft on blur without changing the atom', async () => {
    const view = await mount([1], { 1: { color: '#abcdef', scale: 1.35 } });
    await change('Selected atom size multiplier', '20');
    expect(input('Selected atom size multiplier').value).toBe('20');
    expect(view.workspace().atomOverrides[1]).toEqual({ color: '#abcdef', scale: 1.35 });
    await act(async () => input('Selected atom size multiplier').dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(input('Selected atom size multiplier').value).toBe('1.35');
    expect(view.onWorkspace).not.toHaveBeenCalled();
  });

  it('indicates mixed values and applies edits across only the selected atoms', async () => {
    const view = await mount([0, 1], {
      0: { color: '#112233', scale: .5 }, 1: { color: '#abcdef', scale: 1.5 },
      2: { color: '#fedcba', scale: .75 },
    });
    expect(container.textContent).toMatch(/mixed/i);
    await change('Selected atom color', '#00ff00');
    expect(view.workspace().atomOverrides).toEqual({
      0: { color: '#00ff00', scale: .5 }, 1: { color: '#00ff00', scale: 1.5 },
      2: { color: '#fedcba', scale: .75 },
    });
    await change('Selected atom size multiplier', '1.2');
    expect(view.workspace().atomOverrides).toEqual({
      0: { color: '#00ff00', scale: 1.2 }, 1: { color: '#00ff00', scale: 1.2 },
      2: { color: '#fedcba', scale: .75 },
    });
    expect(container.textContent).not.toMatch(/mixed/i);
  });

  it('resets color and size independently, preserving other atoms and the other property', async () => {
    const view = await mount([1], {
      0: { color: '#445566', scale: 1.5 }, 1: { color: '#abcdef', scale: .75 },
    }, { elementColors: { N: '#123456' } });
    await click('Use structure color');
    expect(input('Selected atom color').value).toBe('#123456');
    expect(view.workspace().atomOverrides).toEqual({ 0: { color: '#445566', scale: 1.5 }, 1: { scale: .75 } });
    await change('Selected atom color', '#00ff00');
    await click('Reset atom size');
    expect(input('Selected atom size').value).toBe('1');
    expect(view.workspace().atomOverrides).toEqual({ 0: { color: '#445566', scale: 1.5 }, 1: { color: '#00ff00' } });
  });

  it('restores structure style only for the selection', async () => {
    const view = await mount([0, 1], {
      0: { color: '#112233', scale: .5 }, 1: { color: '#abcdef', scale: 1.5 },
      2: { color: '#fedcba', scale: .75 },
    });
    await click('Restore structure style');
    expect(view.workspace().atomOverrides).toEqual({ 2: { color: '#fedcba', scale: .75 } });
  });
});
