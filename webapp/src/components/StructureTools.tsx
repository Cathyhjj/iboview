import { useEffect, useState } from 'react';
import type { Atom as AtomData } from '../lib/importers';
import type { WorkspaceState, AtomStyle } from '../lib/workspace-state';
import { elementDisplayColor, type MoleculeAppearance } from '../lib/molecule-appearance';
import './selected-atom-appearance.css';

export function LocalAppearance({ atoms, settings, selected, workspace, onWorkspace, onClear }: {
  atoms: AtomData[]; settings: MoleculeAppearance; selected: number[]; workspace: WorkspaceState;
  onWorkspace: (patch: Partial<WorkspaceState>) => void; onClear: () => void;
}) {
  const styles = selected.map(index => ({
    color: workspace.atomOverrides[index]?.color ?? elementDisplayColor(atoms[index]?.element ?? '', settings),
    scale: workspace.atomOverrides[index]?.scale ?? 1,
  }));
  const first = styles[0];
  const mixedColor = styles.some(style => style.color.toLowerCase() !== first.color.toLowerCase());
  const mixedSize = styles.some(style => style.scale !== first.scale);
  const sizeValue = first && !mixedSize ? String(first.scale) : '';
  const selectionKey = selected.join(',');
  const [sizeDraft, setSizeDraft] = useState(sizeValue);
  useEffect(() => { setSizeDraft(sizeValue); }, [sizeValue, selectionKey]);
  const labels = selected.map(index => `${atoms[index]?.element ?? 'Atom '}${index + 1}`);
  const change = (patch: AtomStyle) => onWorkspace({ atomOverrides: { ...workspace.atomOverrides,
    ...Object.fromEntries(selected.map(index => [index, { ...workspace.atomOverrides[index], ...patch }])) } });
  const reset = (field?: keyof AtomStyle) => {
    const atomOverrides = { ...workspace.atomOverrides };
    selected.forEach(index => {
      const style = { ...atomOverrides[index] };
      if (field) delete style[field];
      if (field && Object.keys(style).length) atomOverrides[index] = style;
      else delete atomOverrides[index];
    });
    onWorkspace({ atomOverrides });
  };
  const resize = (value: string) => {
    const scale = Number(value);
    if (value.trim() && Number.isFinite(scale) && scale >= .4 && scale <= 2) change({ scale });
  };
  if (!first) return null;
  return <section className="object-tools selected-atom-appearance" aria-label="Selected atom appearance">
    <h3>{selected.length === 1 ? `Selected atom · ${labels[0]}` : `${selected.length} selected atoms`}</h3>
    {selected.length > 1 && <p className="selected-atom-labels">{labels.slice(0, 8).join(', ')}{labels.length > 8 ? ` +${labels.length - 8} more` : ''}</p>}
    <p className="tool-note">Color and size changes apply only to this selection. Material and representation follow the structure.</p>
    <label className="tool-row">Atom color<span className="selected-color-value"><span>{mixedColor ? 'Mixed' : first.color.toUpperCase()}</span><input type="color" aria-label="Selected atom color" aria-describedby="selected-color-note" value={first.color} onChange={event => change({ color: event.target.value })} /></span></label>
    <p className="tool-note" id="selected-color-note">{mixedColor ? 'Mixed colors. Pick a color to apply it to every selected atom.' : 'Pick a color to override the structure color for this selection.'}</p>
    <button className="tool-button" disabled={!selected.some(index => workspace.atomOverrides[index]?.color !== undefined)} onClick={() => reset('color')}>Use structure color</button>
    <label className="tool-slider">Relative atom size <output>{mixedSize ? 'Mixed' : `${first.scale.toFixed(2)}×`}</output><input aria-label="Selected atom size" type="range" min=".4" max="2" step=".05" value={first.scale} onChange={event => resize(event.target.value)} /></label>
    <label className="tool-row">Size multiplier<input className="selected-atom-size" aria-label="Selected atom size multiplier" type="number" min=".4" max="2" step=".05" placeholder={mixedSize ? 'Mixed' : undefined} value={sizeDraft} onChange={event => { setSizeDraft(event.target.value); resize(event.target.value); }} onBlur={() => setSizeDraft(sizeValue)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>
    <p className="tool-note">{mixedSize ? 'Mixed sizes. Set a value to apply it to every selected atom. ' : ''}1× follows the structure size; range 0.4–2×.</p>
    <button className="tool-button" disabled={!selected.some(index => workspace.atomOverrides[index]?.scale !== undefined)} onClick={() => reset('scale')}>Reset atom size</button>
    <button className="tool-button" onClick={() => reset()}>Restore structure style</button>
    <button className="tool-button" onClick={onClear}>Edit entire structure</button>
  </section>;
}
