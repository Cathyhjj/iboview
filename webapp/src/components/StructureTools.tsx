import { useEffect, useState } from 'react';
import { Box, Eye, EyeOff, Layers3, Atom, Tag, Trash2, Plus, Search } from 'lucide-react';
import type { Atom as AtomData } from '../lib/importers';
import type { WorkspaceState, AtomStyle } from '../lib/workspace-state';
import { elementDisplayColor, type MoleculeAppearance } from '../lib/molecule-appearance';
import type { Scene } from '../types';

export type ObjectTarget = 'molecule' | 'orbital' | 'cell' | 'polyhedra';

export function SceneObjects({ scene, workspace, target, surface, onTarget, onWorkspace, onSurface }: {
  scene?: Scene; workspace: WorkspaceState; target: ObjectTarget; surface: boolean;
  onTarget: (target: ObjectTarget) => void; onWorkspace: (patch: Partial<WorkspaceState>) => void; onSurface: () => void;
}) {
  const rows = [
    { id: 'molecule' as const, name: 'Atoms & bonds', icon: Atom, visible: workspace.structureVisible, toggle: () => onWorkspace({ structureVisible: !workspace.structureVisible }) },
    ...(scene?.crystal ? [{ id: 'cell' as const, name: 'Unit cell', icon: Box, visible: workspace.cellVisible, toggle: () => onWorkspace({ cellVisible: !workspace.cellVisible }) }] : []),
    ...(workspace.polyhedraCenters.length ? [{ id: 'polyhedra' as const, name: 'Polyhedra', icon: Layers3, visible: workspace.polyhedraVisible, toggle: () => onWorkspace({ polyhedraVisible: !workspace.polyhedraVisible }) }] : []),
    ...(scene?.volume ? [{ id: 'orbital' as const, name: 'Orbital surface', icon: Layers3, visible: surface, toggle: onSurface }] : []),
  ];
  return <div className="scene-objects" aria-label="Scene objects">{rows.map(row => <div className={`scene-object ${target === row.id ? 'selected' : ''}`} key={row.id}>
    <button className="scene-object-name" aria-pressed={target === row.id} onClick={() => onTarget(row.id)}><row.icon size={15} /><span>{row.name}</span></button>
    <button className="icon-button" aria-label={`${row.visible ? 'Hide' : 'Show'} ${row.name.toLowerCase()}`} onClick={row.toggle}>{row.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
  </div>)}</div>;
}

export function SelectionTools({ atoms, selected, workspace, onSelect, onWorkspace, onExtract }: {
  atoms: AtomData[]; selected: number[]; workspace: WorkspaceState; onSelect: (indices: number[]) => void;
  onWorkspace: (patch: Partial<WorkspaceState>) => void; onExtract: () => void;
}) {
  const [filter, setFilter] = useState('');
  const [groupName, setGroupName] = useState('');
  const elements = [...new Set(atoms.map(atom => atom.element))];
  const matches = atoms.flatMap((atom, index) => !filter || `${atom.element}${index + 1}`.toLowerCase().includes(filter.toLowerCase()) ? [index] : []);
  return <>
    <details className="scene-section"><summary><Search size={13} />Find & select atoms <span>{atoms.length}</span></summary>
      <input className="atom-search" aria-label="Find atoms" placeholder="Element or label, e.g. Fe or C12" value={filter} onChange={event => setFilter(event.target.value)} />
      <div className="element-filter">{elements.map(element => <button key={element} onClick={() => onSelect(atoms.flatMap((atom, index) => atom.element === element ? [index] : []))}>{element}</button>)}</div>
      <div className="selection-actions"><button onClick={() => onSelect(matches)}>Select matching</button><button onClick={() => onSelect([])}>Clear</button></div>
      <div className="atom-results">{matches.slice(0, 150).map(index => <button key={index} aria-pressed={selected.includes(index)} onClick={() => onSelect(selected.includes(index) ? selected.filter(i => i !== index) : [...selected, index])}><span>{atoms[index].element}{index + 1}</span><small>{[atoms[index].x, atoms[index].y, atoms[index].z].map(n => n.toFixed(2)).join(', ')}</small></button>)}</div>
      {matches.length > 150 && <p className="tool-note">Showing 150 matches. Refine the search to see more.</p>}
    </details>
    <details className="scene-section" open><summary><Tag size={13} />Saved selections <span>{workspace.groups.length}</span></summary>
      {workspace.groups.map(group => <div className="selection-group" key={group.id}><button onClick={() => onSelect(group.indices)}><span>{group.name}</span><small>{group.indices.length} atoms</small></button><button className="icon-button" aria-label={`Remove selection ${group.name}`} onClick={() => onWorkspace({ groups: workspace.groups.filter(item => item.id !== group.id) })}><Trash2 size={12} /></button></div>)}
      {!workspace.groups.length && <p className="tool-note">Keep a metal center, ligand or coordination shell one click away.</p>}
      <form className="save-selection" onSubmit={event => { event.preventDefault(); if (!selected.length || !groupName.trim()) return; onWorkspace({ groups: [...workspace.groups, { id: crypto.randomUUID(), name: groupName.trim(), indices: [...selected] }] }); setGroupName(''); }}>
        <input aria-label="Selection name" placeholder="Name this selection" value={groupName} maxLength={100} onChange={event => setGroupName(event.target.value)} />
        <button className="icon-button" aria-label="Save selection" disabled={!selected.length || !groupName.trim()}><Plus size={15} /></button>
      </form>
      {selected.length > 0 && <button className="tool-button" onClick={onExtract}>Export selected atoms as XYZ</button>}
    </details>
  </>;
}

export function LocalAppearance({ atoms, settings, selected, workspace, onWorkspace, onClear }: {
  atoms: AtomData[]; settings: MoleculeAppearance; selected: number[]; workspace: WorkspaceState;
  onWorkspace: (patch: Partial<WorkspaceState>) => void; onClear: () => void;
}) {
  const styles = selected.map(index => ({
    color: workspace.atomOverrides[index]?.color ?? (settings.colorMode === 'structure-gradient' ? settings.atomColor : elementDisplayColor(atoms[index]?.element ?? '', settings)),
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
  const inheritedGradient = settings.colorMode.endsWith('gradient') && selected.some(index => !workspace.atomOverrides[index]?.color);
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
    <p className="tool-note" id="selected-color-note">{mixedColor ? 'Mixed colors. Pick a color to apply it to every selected atom.' : inheritedGradient ? 'The swatch shows the base color. Pick a color to replace the gradient for this selection.' : 'Pick a color to override the structure color for this selection.'}</p>
    <button className="tool-button" disabled={!selected.some(index => workspace.atomOverrides[index]?.color !== undefined)} onClick={() => reset('color')}>Use structure color</button>
    <label className="tool-slider">Relative atom size <output>{mixedSize ? 'Mixed' : `${first.scale.toFixed(2)}×`}</output><input aria-label="Selected atom size" type="range" min=".4" max="2" step=".05" value={first.scale} onChange={event => resize(event.target.value)} /></label>
    <label className="tool-row">Size multiplier<input className="selected-atom-size" aria-label="Selected atom size multiplier" type="number" min=".4" max="2" step=".05" placeholder={mixedSize ? 'Mixed' : undefined} value={sizeDraft} onChange={event => { setSizeDraft(event.target.value); resize(event.target.value); }} onBlur={() => setSizeDraft(sizeValue)} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} /></label>
    <p className="tool-note">{mixedSize ? 'Mixed sizes. Set a value to apply it to every selected atom. ' : ''}1× follows the structure size; range 0.4–2×.</p>
    <button className="tool-button" disabled={!selected.some(index => workspace.atomOverrides[index]?.scale !== undefined)} onClick={() => reset('scale')}>Reset atom size</button>
    <div className="tool-actions"><button onClick={() => onWorkspace({ hiddenAtoms: [...new Set([...workspace.hiddenAtoms, ...selected])] })}>Hide selected</button><button onClick={() => onWorkspace({ hiddenAtoms: workspace.hiddenAtoms.filter(i => !selected.includes(i)) })}>Show selected</button></div>
    <button className="tool-button" onClick={() => reset()}>Restore structure style</button>
    <button className="tool-button" onClick={() => onWorkspace({ polyhedraCenters: [...new Set([...workspace.polyhedraCenters, ...selected])], polyhedraVisible: true })}>Create coordination polyhedra</button>
    <button className="tool-button" onClick={onClear}>Edit entire structure</button>
  </section>;
}

export function CrystalTools({ scene, workspace, onWorkspace, onRepeats }: {
  scene: Scene; workspace: WorkspaceState; onWorkspace: (patch: Partial<WorkspaceState>) => void;
  onRepeats: (repeats: [number, number, number]) => void;
}) {
  if (!scene.crystal) return null;
  return <section className="object-tools"><h3>Crystal</h3>
    <div className="crystal-repeat">{['a', 'b', 'c'].map((axis, index) => <label key={axis}>Along {axis}<input type="number" aria-label={`Repeat along ${axis}`} min="1" max="8" value={workspace.repeats[index]} onChange={event => { const count = Number(event.target.value); if (!Number.isInteger(count) || count < 1 || count > 8) return; const repeats = [...workspace.repeats] as [number,number,number]; repeats[index] = count; onRepeats(repeats); }} /></label>)}</div>
    <p className="tool-note">{scene.crystal.atoms.length} atoms per cell · {scene.crystal.format.toUpperCase()} · coordinates in Å</p>
    <label className="tool-row">Max bond distance (Å)<input type="number" aria-label="Maximum bond distance" min="0" max="10" step=".05" value={workspace.bondDistanceLimit} onChange={event => onWorkspace({ bondDistanceLimit: Number(event.target.value) })} /></label>
    <p className="tool-note">0 uses element radii only. A positive value also caps the bond search distance.</p>
    <label className="tool-row">Cell boundary<input type="checkbox" checked={workspace.cellVisible} onChange={event => onWorkspace({ cellVisible: event.target.checked })} /></label>
    <label className="tool-row">Boundary color<input type="color" value={workspace.cellColor} onChange={event => onWorkspace({ cellColor: event.target.value })} /></label>
    <label className="tool-slider">Line width<input aria-label="Cell line width" type="range" min=".005" max=".12" step=".005" value={workspace.cellWidth} onChange={event => onWorkspace({ cellWidth: Number(event.target.value) })} /></label>
    <p className="tool-note">Shown as a finite supercell. Bonds connect atoms inside the displayed range. Use a larger repeat range to inspect boundary coordination.</p>
  </section>;
}

export function PolyhedraTools({ workspace, onWorkspace }: { workspace: WorkspaceState; onWorkspace: (patch: Partial<WorkspaceState>) => void }) {
  return <section className="object-tools"><h3>Coordination polyhedra</h3>
    <p className="tool-note">{workspace.polyhedraCenters.length} selected centers. Faces enclose neighboring visible atoms within the cutoff.</p>
    <label className="tool-slider">Neighbor cutoff <output>{workspace.polyhedraCutoff.toFixed(2)} Å</output><input aria-label="Polyhedron neighbor cutoff" type="range" min=".5" max="6" step=".05" value={workspace.polyhedraCutoff} onChange={event => onWorkspace({ polyhedraCutoff: Number(event.target.value) })} /></label>
    <label className="tool-row">Face color<input type="color" value={workspace.polyhedraColor} onChange={event => onWorkspace({ polyhedraColor: event.target.value })} /></label>
    <label className="tool-slider">Opacity <output>{Math.round(workspace.polyhedraOpacity * 100)}%</output><input aria-label="Polyhedron opacity" type="range" min=".05" max="1" step=".05" value={workspace.polyhedraOpacity} onChange={event => onWorkspace({ polyhedraOpacity: Number(event.target.value) })} /></label>
    <button className="tool-button" onClick={() => onWorkspace({ polyhedraCenters: [] })}>Remove polyhedra</button>
    <p className="tool-note">At least three noncollinear neighbors are needed. Planar neighbors form a flat face. The cutoff is a display choice, not a bond-order assignment.</p>
  </section>;
}
