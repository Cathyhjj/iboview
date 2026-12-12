import { describe, expect, it } from 'vitest';
import { atomCmapColor, gradientCmapColor, normalizeAtomCmap, normalizeGradientCmap } from '../src/lib/molecule-colormaps';

describe('molecular colormap normalization', () => {
  it('ignores absent or invalid colormaps', () => {
    for (const value of [null, undefined, [], 'turbo', {}, { palette: 'unknown' }]) {
      expect(normalizeAtomCmap(value)).toBeNull();
      expect(normalizeGradientCmap(value)).toBeNull();
    }
    expect(normalizeAtomCmap({ palette: 'turbo' })).toBeNull();
    expect(normalizeAtomCmap({ palette: 'turbo', elements: ['Xx', 'cu', '', 29] })).toBeNull();
    expect(normalizeGradientCmap({ palette: 'classic' })).toBeNull();
  });

  it('stores a separate, sorted list of valid unique elements', () => {
    const source = { palette: 'turbo', reversed: true, elements: ['O', 'Cu', 'O', 'Og', 'H', 'Xx', 'cu', 29] };
    const result = normalizeAtomCmap(source)!;
    expect(result).toEqual({ palette: 'turbo', reversed: true, vmin: 0, vmax: 1, elements: ['Cu', 'H', 'O', 'Og'] });
    source.elements.push('N');
    expect(result.elements).not.toContain('N');
    const clone = normalizeAtomCmap(result)!;
    clone.elements.push('C');
    expect(result.elements).not.toContain('C');
    expect(clone.elements).not.toBe(result.elements);
  });

  it('bounds invalid ranges and restores the minimum selectable span', () => {
    expect(normalizeAtomCmap({ palette: 'viridis', elements: ['Cu', 'O'], reversed: 'yes', vmin: -5, vmax: 5 }))
      .toMatchObject({ reversed: false, vmin: 0, vmax: 1 });
    expect(normalizeGradientCmap({ palette: 'viridis', vmin: NaN, vmax: Infinity }))
      .toEqual({ palette: 'viridis', vmin: 0, vmax: 1 });
    expect(normalizeGradientCmap({ palette: 'viridis', vmin: 0.99, vmax: 0.2 }))
      .toEqual({ palette: 'viridis', vmin: 0.98, vmax: 1 });
    const narrow = normalizeAtomCmap({ palette: 'viridis', elements: ['Cu'], vmin: 0.4, vmax: 0.4 })!;
    expect(narrow.vmin).toBe(0.4);
    expect(narrow.vmax).toBeCloseTo(0.42);
  });
});

describe('element colormap sampling', () => {
  it('keeps assignments stable across atom order, repeats, and which elements are drawn', () => {
    const first = normalizeAtomCmap({ palette: 'coolwarm', elements: ['O', 'Cu', 'H', 'O'], vmin: 0.125, vmax: 0.625 })!;
    const reordered = normalizeAtomCmap({ palette: 'coolwarm', elements: ['H', 'Cu', 'O'], vmin: 0.125, vmax: 0.625 })!;
    expect(first).toEqual(reordered);
    expect(atomCmapColor('Cu', first)).toBe('#6282ea');
    expect(atomCmapColor('H', first)).toBe('#b9d0f9');
    expect(atomCmapColor('O', first)).toBe('#f5c4ac');
    expect(['O', 'Cu'].map(element => atomCmapColor(element, first))).toEqual(['#f5c4ac', '#6282ea']);
    expect(atomCmapColor('N', first)).toBeUndefined();
  });

  it('uses the full cmap and samples a single element at its midpoint', () => {
    const pair = normalizeAtomCmap({ palette: 'viridis', elements: ['Cu', 'O'] })!;
    expect(atomCmapColor('Cu', pair)).toBe('#440154');
    expect(atomCmapColor('O', pair)).toBe('#fde725');
    const single = normalizeAtomCmap({ palette: 'turbo', elements: ['Cu'] })!;
    expect(atomCmapColor('Cu', single)).toBe('#a4fc3c');
  });

  it('reverses continuous maps in visible range coordinates', () => {
    const cmap = normalizeAtomCmap({ palette: 'coolwarm', elements: ['Cu', 'O'], reversed: true, vmin: 0.125, vmax: 0.625 })!;
    expect(atomCmapColor('Cu', cmap)).toBe('#dd5f4b');
    expect(atomCmapColor('O', cmap)).toBe('#b9d0f9');
  });

  it('supports categorical colors independently of continuous range controls', () => {
    const cmap = normalizeAtomCmap({ palette: 'classic', elements: ['O', 'Cu'], vmin: 0.2, vmax: 0.8 })!;
    expect(atomCmapColor('Cu', cmap)).toBe('#16736b');
    expect(atomCmapColor('O', cmap)).toBe('#c37b38');
    expect(atomCmapColor('Cu', { ...cmap, reversed: true })).toBe('#c37b38');
    expect(atomCmapColor('O', { ...cmap, reversed: true })).toBe('#16736b');
  });
});

describe('molecular gradient colormap sampling', () => {
  it('retains internal cmap colors rather than interpolating only its endpoints', () => {
    const cmap = normalizeGradientCmap({ palette: 'turbo' })!;
    expect([0, 0.25, 0.5, 0.75, 1].map(t => gradientCmapColor(t, cmap, false)))
      .toEqual(['#30123b', '#28bceb', '#a4fc3c', '#fb7e21', '#7a0403']);
  });

  it('maps the selected visible range before reversing the full cmap', () => {
    const cmap = normalizeGradientCmap({ palette: 'coolwarm', vmin: 0.125, vmax: 0.625 })!;
    expect([0, 0.5, 1].map(t => gradientCmapColor(t, cmap, false)))
      .toEqual(['#6282ea', '#b9d0f9', '#f5c4ac']);
    expect([0, 0.5, 1].map(t => gradientCmapColor(t, cmap, true)))
      .toEqual(['#dd5f4b', '#f5c4ac', '#b9d0f9']);
    expect(gradientCmapColor(-1, cmap, false)).toBe('#6282ea');
    expect(gradientCmapColor(2, cmap, false)).toBe('#f5c4ac');
  });
});
