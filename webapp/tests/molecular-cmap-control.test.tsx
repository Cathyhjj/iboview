// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MolecularAppearanceControl } from '../src/components/MolecularAppearanceControl';
import { normalizeMoleculeAppearance, sampleMoleculeGradient, type MoleculeAppearance } from '../src/lib/molecule-appearance';
import { parseAppearanceConfig, serializeAppearanceConfig } from '../src/lib/appearance-config';
import { DEFAULT_ORBITAL_COLORS, orbitalPhaseColors } from '../src/lib/orbital-colors';
import { sampleColormap } from '../src/lib/palettes/athena-colormaps';
import { buildMolecule } from '../src/render/geometry';
import type { DisplaySettings } from '../src/types';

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

async function mount(appearance: Partial<MoleculeAppearance> = {}, elements = ['O', 'Cu']) {
  let settings = normalizeMoleculeAppearance(appearance);
  function render() {
    root.render(<MolecularAppearanceControl value={settings} elements={elements} onChange={value => {
      settings = normalizeMoleculeAppearance(value);
      render();
    }} />);
  }
  await act(async () => render());
  return () => settings;
}

function input(element: string) {
  const control = container.querySelector<HTMLInputElement>(`input[aria-label="${element} atom color"]`);
  expect(control, `${element} color input`).not.toBeNull();
  return control!;
}

async function editColor(element: string, color: string) {
  const control = input(element);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(control, color);
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function choose(label: string, name: string) {
  const trigger = container.querySelector<HTMLButtonElement>(`[role="combobox"][aria-label="${label}"]`);
  expect(trigger).not.toBeNull();
  await act(async () => trigger!.click());
  const option = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')]
    .find(item => item.getAttribute('aria-label')?.startsWith(name));
  expect(option, name).toBeDefined();
  await act(async () => option!.click());
  expect(trigger!.getAttribute('aria-expanded')).toBe('false');
}

async function clickText(text: string, scope: ParentNode = container) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === text);
  expect(button, text).toBeDefined();
  await act(async () => button!.click());
}

describe('molecular cmap controls', () => {
  it('applies categorical and continuous maps to Cu/O from the visible picker', async () => {
    const settings = await mount({}, ['O', 'Cu', 'O']);
    await choose('Element colormap', 'Classic');
    expect(input('Cu').value).toBe('#16736b');
    expect(input('O').value).toBe('#c37b38');
    expect(settings().elementColors).toEqual({});
    await choose('Element colormap', 'Viridis');
    expect(input('Cu').value).toBe('#440154');
    expect(input('O').value).toBe('#fde725');
    await clickText('Reverse element cmap');
    expect(input('Cu').value).toBe('#fde725');
    expect(input('O').value).toBe('#440154');
  });

  it('preserves manually chosen colors across cmaps and native palettes until an explicit reset', async () => {
    const settings = await mount();
    await editColor('Cu', '#123456');
    await editColor('O', '#abcdef');
    await choose('Element colormap', 'Magma');
    await clickText('Reverse element cmap');
    expect(input('Cu').value).toBe('#123456');
    expect(input('O').value).toBe('#abcdef');
    const palettes = container.querySelector('[aria-label="Atom color palette"]')!;
    for (const palette of ['IboView', 'Studio', 'Pastel', 'Vivid']) {
      await clickText(palette, palettes);
      expect(input('Cu').value).toBe('#123456');
      expect(input('O').value).toBe('#abcdef');
      expect(settings().elementColors).toEqual({ Cu: '#123456', O: '#abcdef' });
    }
    await choose('Element colormap', 'Colorblind');
    await clickText('Reset');
    expect(settings().elementColors).toEqual({});
    expect(input('Cu').value).toBe('#0072b2');
    expect(input('O').value).toBe('#e69f00');
  });

  it('keeps element assignments stable while hydrogens are hidden, including choosing another cmap', async () => {
    await mount({}, ['O', 'H', 'Cu']);
    await choose('Element colormap', 'Plasma');
    const before = [input('Cu').value, input('O').value];
    await clickText('Hydrogens');
    expect(container.querySelector('[aria-label="H atom color"]')).toBeNull();
    expect([input('Cu').value, input('O').value]).toEqual(before);
    await choose('Element colormap', 'Classic');
    expect(input('Cu').value).toBe('#16736b');
    expect(input('O').value).toBe('#7470b0');
    await clickText('Hydrogens');
    expect(input('H').value).toBe('#c37b38');
    expect(input('Cu').value).toBe('#16736b');
    expect(input('O').value).toBe('#7470b0');
  });

  it('renders the full selected gradient and preserves its mesh colors through a saved config', async () => {
    const settings = await mount({ colorMode: 'structure-gradient', gradientAxis: 'x', bonds: false });
    const atoms = [{ element: 'Cu', x: -1, y: 0, z: 0 }, { element: 'O', x: 1, y: 0, z: 0 }];
    const before = buildMolecule(atoms, settings());
    await choose('Gradient colormap', 'Turbo');
    const selected = settings();
    const rendered = buildMolecule(atoms, selected);
    expect(rendered.positions).toEqual(before.positions);
    expect(rendered.indices).toEqual(before.indices);
    expect(rendered.colors).not.toEqual(before.colors);
    const rgb = (hex: string) => [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
    for (const position of [.125, .25, .625, .875]) {
      expect(sampleMoleculeGradient(position, '#123456', selected)).toEqual([...rgb(sampleColormap('turbo', position)), 1]);
    }
    const display: DisplaySettings = { ...selected, isovalue: .05, surface: false, spinning: false,
      opacity: 1, material: 'extra', ...orbitalPhaseColors(DEFAULT_ORBITAL_COLORS) };
    const restored = parseAppearanceConfig(serializeAppearanceConfig({ settings: display,
      colors: DEFAULT_ORBITAL_COLORS, theme: 'light' })).appearance;
    expect(restored.gradientCmap).toEqual(selected.gradientCmap);
    expect(buildMolecule(atoms, restored).colors).toEqual(rendered.colors);
    await choose('Gradient colormap', 'Custom gradient');
    expect(settings().gradientCmap).toBeNull();
    expect(buildMolecule(atoms, settings()).colors).toEqual(before.colors);
  });
});
