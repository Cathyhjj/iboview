import { useId } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { ColorRampPicker } from './ColorRampPicker';
import { colormapOptions, isAthenaColormap } from '../lib/palettes/athena-colormaps';
import { plotPaletteOptions } from '../lib/palettes/athena-plot-colors';
import { normalizeAtomCmap } from '../lib/molecule-colormaps';
import {
  ATOM_PALETTES, DEFAULT_MOLECULE_APPEARANCE, MOLECULE_PRESETS, MOLECULE_COLOR_MODES, REPRESENTATIONS,
  elementDisplayColor, sampleMoleculeGradient, type MoleculeAppearance,
} from '../lib/molecule-appearance';
import './molecular-appearance.css';
import './molecular-gradient.css';

function MoleculePreview({ value }: { value: MoleculeAppearance }) {
  const id = useId().replace(/:/g, '');
  const nodes = [
    { x: 26, y: 35, element: 'C' }, { x: 46, y: 24, element: 'C' },
    { x: 67, y: 35, element: 'O' }, { x: 46, y: 47, element: 'N' },
    { x: 11, y: 25, element: 'H' }, { x: 46, y: 8, element: 'H' },
    { x: 83, y: 26, element: 'H' },
  ];
  const isGradient = value.colorMode === 'atom-gradient' || value.colorMode === 'structure-gradient';
  const gradientDirection = value.gradientAxis === 'x' ? { x1: '0%', y1: '50%', x2: '100%', y2: '50%' }
    : value.gradientAxis === 'z' ? { x1: '0%', y1: '100%', x2: '100%', y2: '0%' } : { x1: '50%', y1: '100%', x2: '50%', y2: '0%' };
  const gradientStops = (base: string) => Array.from({ length: value.gradientCmap ? 33 : 5 }, (_, index) => index / (value.gradientCmap ? 32 : 4)).map(t => {
    const channels = sampleMoleculeGradient(t, base, value);
    return <stop key={t} offset={t} stopColor={`rgb(${channels.slice(0, 3).map(channel => Math.round(channel * 255)).join(',')})`} />;
  });
  const connections = [[0, 1], [1, 2], [1, 3], [0, 4], [1, 5], [2, 6]];
  const wire = value.style === 'wireframe';
  const space = value.style === 'space-fill';
  const sticks = value.style === 'stick';
  const bondWidth = (wire ? 1.8 : sticks ? 5.5 : 3.8) * value.bondScale;
  return <svg className="mol-preset-preview" viewBox="0 0 94 60" aria-hidden="true">
    <defs>
      <linearGradient id={`${id}-whole`} {...gradientDirection} gradientUnits="userSpaceOnUse">{gradientStops(value.atomColor)}</linearGradient>
      {nodes.map((node, index) => <g key={index}>
        <linearGradient id={`${id}-gradient-${index}`} {...gradientDirection}>{gradientStops(elementDisplayColor(node.element, value))}</linearGradient>
        <radialGradient id={`${id}-atom-${index}`} cx="33%" cy="26%" r="75%">
          <stop offset="0" stopColor="#fff" stopOpacity={value.atomMaterial === 'soft' ? '.25' : '.85'} />
          <stop offset=".32" stopColor={elementDisplayColor(node.element, value)} />
          <stop offset="1" stopColor={elementDisplayColor(node.element, value)} />
        </radialGradient>
      </g>)}
      <radialGradient id={`${id}-shine`} cx="32%" cy="25%" r="75%">
        <stop offset="0" stopColor="white" stopOpacity={value.atomMaterial === 'soft' ? '.3' : '.85'} />
        <stop offset=".4" stopColor="white" stopOpacity="0" />
        <stop offset="1" stopColor="#201a37" stopOpacity=".2" />
      </radialGradient>
    </defs>
    <ellipse cx="47" cy="54" rx="30" ry="3" fill="currentColor" opacity=".045" />
    {value.bonds && !space && value.style !== 'spheres' && connections.map(([a, b]) => {
      const first = nodes[a], second = nodes[b];
      if (!value.hydrogens && (first.element === 'H' || second.element === 'H')) return null;
      const middle = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      return <g key={`${a}-${b}`} strokeWidth={bondWidth} strokeLinecap="round">
        <line x1={first.x} y1={first.y} x2={middle.x} y2={middle.y}
          stroke={value.bondColorMode === 'uniform' ? value.bondColor : value.colorMode === 'structure-gradient' ? `url(#${id}-whole)` : elementDisplayColor(first.element, value)} />
        <line x1={middle.x} y1={middle.y} x2={second.x} y2={second.y}
          stroke={value.bondColorMode === 'uniform' ? value.bondColor : value.colorMode === 'structure-gradient' ? `url(#${id}-whole)` : elementDisplayColor(second.element, value)} />
      </g>;
    })}
    {nodes.map((node, index) => {
      if (!value.hydrogens && node.element === 'H') return null;
      const radius = (space ? 13 : wire ? 1.6 : sticks ? 3.3 : 7.7)
        * (node.element === 'H' ? .65 * value.hydrogenScale : 1) * value.atomScale;
      const fill = value.colorMode === 'structure-gradient' ? `url(#${id}-whole)` : value.colorMode === 'atom-gradient' ? `url(#${id}-gradient-${index})` : `url(#${id}-atom-${index})`;
      return <g key={index}><circle cx={node.x} cy={node.y} r={radius} fill={fill} />
        {isGradient && <circle cx={node.x} cy={node.y} r={radius} fill={`url(#${id}-shine)`} />}
      </g>;
    })}
  </svg>;
}

function SizeSlider({ id, label, value, min, max, onChange, disabled = false }: {
  id: string; label: string; value: number; min: number; max: number;
  onChange: (value: number) => void; disabled?: boolean;
}) {
  return <div className={`mol-size-control${disabled ? ' is-disabled' : ''}`}>
    <label htmlFor={id}><span>{label}</span><output htmlFor={id}>{value.toFixed(2)}×</output></label>
    <input id={id} type="range" min={min} max={max} step=".05" value={value} disabled={disabled}
      aria-valuetext={`${value.toFixed(2)} times`} onChange={event => onChange(Number(event.target.value))} />
  </div>;
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return <button type="button" className="mol-toggle" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}>
    <span>{label}</span><span className={`switch${checked ? ' on' : ''}`} aria-hidden="true"><span /></span>
  </button>;
}

function matchesPreset(value: MoleculeAppearance, preset: MoleculeAppearance) {
  return Object.keys(preset).every(key => {
    if (key === 'atomCmap' || key === 'gradientCmap') return JSON.stringify(value[key]) === JSON.stringify(preset[key]);
    if (key === 'gradientColors') return value.gradientColors.join(',') === preset.gradientColors.join(',');
    if (key === 'elementColors') return Object.keys(value.elementColors).length === Object.keys(preset.elementColors).length
      && Object.entries(value.elementColors).every(([element, color]) => preset.elementColors[element] === color);
    return value[key as keyof MoleculeAppearance] === preset[key as keyof MoleculeAppearance];
  });
}

export function MolecularAppearanceControl({ value, elements, onChange }: {
  value: MoleculeAppearance; elements: string[]; onChange: (value: MoleculeAppearance) => void;
}) {
  const id = useId();
  const update = (patch: Partial<MoleculeAppearance>) => onChange({ ...value, ...patch });
  const activePreset = MOLECULE_PRESETS.find(preset => matchesPreset(value, preset.settings));
  const visibleElements = [...new Set(elements)].filter(element => value.hydrogens || element !== 'H');
  const bondsVisible = value.bonds && value.style !== 'space-fill' && value.style !== 'spheres';
  const atomCmaps = plotPaletteOptions(value.atomCmap?.reversed);
  const gradientCmaps = colormapOptions(value.gradientReverse);
  const atomPalette = ATOM_PALETTES.find(palette => palette.id === value.atomPalette)!;
  const customRamp = value.gradientReverse ? [...value.gradientColors].reverse() : value.gradientColors;
  return <section className="molecular-appearance" aria-labelledby={`${id}-heading`}>
    <div className="mol-heading">
      <div><h3 id={`${id}-heading`}>Structure</h3><p>Shape, color & finish</p></div>
      <button type="button" className="mol-reset" title="Reset molecular appearance" aria-label="Reset molecular appearance"
        onClick={() => onChange({ ...DEFAULT_MOLECULE_APPEARANCE, elementColors: {} })}><RotateCcw size={13} /></button>
    </div>

    <div className="mol-label-row"><span>Quick looks</span><span className="mol-current-look">{activePreset?.name ?? 'Custom'}</span></div>
    <div className="mol-preset-grid" role="group" aria-label="Molecular appearance presets">
      {MOLECULE_PRESETS.filter(preset => ['original', 'soft-gradient', 'aurora'].includes(preset.id)).map(preset => <button type="button" key={preset.id} className="mol-preset"
        aria-pressed={activePreset?.id === preset.id} title={preset.description}
        onClick={() => onChange({ ...preset.settings, elementColors: { ...preset.settings.elementColors } })}>
        <MoleculePreview value={preset.settings} />
        <span className="mol-preset-name">{preset.name}</span>
        {activePreset?.id === preset.id && <Check className="mol-preset-check" size={11} aria-hidden="true" />}
      </button>)}
    </div>
    <label className="mol-select-row mol-more-looks"><span>More looks</span>
      <select aria-label="Appearance looks" value={activePreset?.id ?? ''} onChange={event => {
        const preset = MOLECULE_PRESETS.find(item => item.id === event.target.value);
        if (preset) onChange({ ...preset.settings, elementColors: { ...preset.settings.elementColors }, gradientColors: [...preset.settings.gradientColors] });
      }}><option value="" disabled>Custom</option>{MOLECULE_PRESETS.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select>
    </label>

    <div className="mol-label-row mol-representation-heading"><span>Representation</span></div>
    <div className="mol-representations" role="group" aria-label="Molecular representation">
      {REPRESENTATIONS.map(representation => <button type="button" key={representation.id} aria-pressed={value.style === representation.id}
        title={representation.description} onClick={() => update({ style: representation.id,
          ...(['stick', 'wireframe'].includes(representation.id) ? { bondStyle: 'cylinder' as const } : {}) })}>{representation.name}</button>)}
    </div>

    <details className="mol-detail" open>
      <summary><span>Atoms & colors</span><span className="mol-summary-end"><i style={{ background: elementDisplayColor('C', value) }} /><ChevronDown size={13} /></span></summary>
      <div className="mol-detail-body">
        <div className="mol-color-modes" role="group" aria-label="Structure color mode">
          {MOLECULE_COLOR_MODES.map(mode => <button key={mode.id} type="button" aria-pressed={value.colorMode === mode.id}
            title={mode.description} onClick={() => update({ colorMode: mode.id, atomPalette: value.atomPalette === 'uniform' ? 'native' : value.atomPalette,
              ...(mode.id === 'uniform' ? { elementColors: {} } : {}), ...(mode.id === 'structure-gradient' ? { bondColorMode: 'element' as const } : {}) })}>
            <MoleculePreview value={{ ...value, colorMode: mode.id, atomPalette: value.atomPalette === 'uniform' ? 'native' : value.atomPalette }} /><span>{mode.name}</span>
          </button>)}
        </div>
        {value.colorMode === 'atom-gradient' && <label className="mol-select-row"><span>Gradient colors</span>
          <select aria-label="Atom gradient color source" value={value.atomGradientSource} onChange={event => update({ atomGradientSource: event.target.value as MoleculeAppearance['atomGradientSource'] })}>
            <option value="element">Follow element colors</option><option value="palette">Custom color ramp</option>
          </select>
        </label>}
        {(value.colorMode === 'atom-gradient' || value.colorMode === 'structure-gradient') && <div className="mol-gradient-controls">
          {(value.colorMode === 'structure-gradient' || value.atomGradientSource === 'palette') && <>
            <div className="mol-cmap-control">
              <div className="mol-label-row"><span>Gradient cmap</span><span>{gradientCmaps.find(option => option.value === value.gradientCmap?.palette)?.label.split(' · ')[0] ?? 'Custom'}</span></div>
              <ColorRampPicker label="Gradient colormap" value={value.gradientCmap?.palette ?? 'custom'}
                options={[{ value: 'custom', label: 'Custom gradient', background: `linear-gradient(90deg, ${customRamp.join(',')})` }, ...gradientCmaps]}
                onChange={palette => update({ gradientCmap: isAthenaColormap(palette) ? { palette, vmin: value.gradientCmap?.vmin ?? 0, vmax: value.gradientCmap?.vmax ?? 1 } : null })}
                range={value.gradientCmap ? { ...value.gradientCmap, minGap: .02,
                  onChange: (vmin, vmax) => update({ gradientCmap: { ...value.gradientCmap!, vmin, vmax } }) } : undefined} />
            </div>
            {!value.gradientCmap && <>
            <div className="mol-gradient-stops">{value.gradientColors.map((stop, index) => <label key={index}><span>{index === 0 ? 'Start' : index === value.gradientColors.length - 1 ? 'End' : 'Middle'}</span>
              <input type="color" value={stop} aria-label={`Gradient ${index === 0 ? 'start' : index === value.gradientColors.length - 1 ? 'end' : 'middle'} color`} onChange={event => {
                const gradientColors = [...value.gradientColors] as MoleculeAppearance['gradientColors']; gradientColors[index] = event.target.value; update({ gradientColors });
              }} />
            </label>)}</div>
            <button className="mol-gradient-stop-toggle" type="button" onClick={() => update({ gradientColors: value.gradientColors.length === 2 ? [value.gradientColors[0], '#b6a1d4', value.gradientColors[1]] : [value.gradientColors[0], value.gradientColors[2]] })}>
              {value.gradientColors.length === 2 ? 'Add middle color' : 'Remove middle color'}
            </button>
            </>}
          </>}
          <label className="mol-select-row"><span>Direction</span><select aria-label="Gradient direction" value={value.gradientAxis} onChange={event => update({ gradientAxis: event.target.value as MoleculeAppearance['gradientAxis'] })}>
            <option value="x">X axis</option><option value="y">Y axis</option><option value="z">Z axis</option>
          </select></label>
          <Switch label="Reverse gradient" checked={value.gradientReverse} onChange={gradientReverse => update({ gradientReverse })} />
          {(['gradientStrength', 'gradientExtent'] as const).map(key => <div className="mol-size-control" key={key}>
            <label htmlFor={`${id}-${key}`}><span>{key === 'gradientStrength' ? 'Gradient strength' : 'Gradient coverage'}</span><output>{Math.round(value[key] * 100)}%</output></label>
            <input id={`${id}-${key}`} type="range" min={key === 'gradientStrength' ? 0 : .05} max={1} step={.05} value={value[key]} onChange={event => update({ [key]: Number(event.target.value) })} />
          </div>)}
          <p className="mol-note">Direction stays attached to the structure as you rotate.</p>
        </div>}
        {(value.colorMode === 'element' || (value.colorMode === 'atom-gradient' && value.atomGradientSource === 'element')) && <>
        <div className="mol-palette-grid" role="group" aria-label="Atom color palette">
          {ATOM_PALETTES.filter(palette => palette.id !== 'uniform').map(palette => <button type="button" key={palette.id} className="mol-palette" aria-pressed={!value.atomCmap && value.atomPalette === palette.id}
            onClick={() => update({ atomPalette: palette.id, atomCmap: null })}>
            <span className="mol-swatches" aria-hidden="true">{palette.swatches.map((color, index) => <i key={index} style={{ background: palette.id === 'uniform' ? value.atomColor : color }} />)}</span>
            <span>{palette.name}</span>
          </button>)}
        </div>
        <div className="mol-cmap-control">
          <div className="mol-label-row"><span>Element cmap</span><span>{atomCmaps.find(option => option.value === value.atomCmap?.palette)?.label.split(' · ')[0] ?? atomPalette.name}</span></div>
          <ColorRampPicker label="Element colormap" value={value.atomCmap?.palette ?? 'element'} disabled={!elements.length}
            options={[{ value: 'element', label: `${atomPalette.name} · element palette`, background: `linear-gradient(90deg, ${atomPalette.swatches.join(',')})` }, ...atomCmaps]}
            onChange={palette => update({ atomCmap: palette === 'element' ? null : normalizeAtomCmap({ palette,
              reversed: value.atomCmap?.reversed ?? false, vmin: value.atomCmap?.vmin ?? 0, vmax: value.atomCmap?.vmax ?? 1, elements }) })}
            range={value.atomCmap && isAthenaColormap(value.atomCmap.palette) ? { ...value.atomCmap, minGap: .02,
              onChange: (vmin, vmax) => update({ atomCmap: { ...value.atomCmap!, vmin, vmax } }) } : undefined} />
          {value.atomCmap && <Switch label="Reverse element cmap" checked={value.atomCmap.reversed}
            onChange={reversed => update({ atomCmap: { ...value.atomCmap!, reversed } })} />}
          {value.atomCmap && Object.keys(value.elementColors).length > 0 && <p className="mol-note">Custom element colors stay fixed. Reset them below to use the cmap for every element.</p>}
        </div>
        </>}
        {value.colorMode === 'uniform' ? <label className="mol-color-row"><span>Atom color</span>
          <input type="color" value={value.atomColor} aria-label="Uniform atom color" onChange={event => update({ atomColor: event.target.value })} />
        </label> : (value.colorMode === 'element' || (value.colorMode === 'atom-gradient' && value.atomGradientSource === 'element')) && visibleElements.length > 0 && <div className="mol-element-colors">
          <div className="mol-element-heading"><span>Element colors</span>{Object.keys(value.elementColors).length > 0
            && <button type="button" onClick={() => update({ elementColors: {} })}>Reset</button>}</div>
          <div className="mol-element-list">{visibleElements.map(element => <label key={element} className="mol-element" title={`Change ${element} color`}>
            <input type="color" value={elementDisplayColor(element, value)} aria-label={`${element} atom color`}
              onChange={event => update({ elementColors: { ...value.elementColors, [element]: event.target.value } })} /><span>{element}</span>
          </label>)}</div>
        </div>}
        <SizeSlider id={`${id}-atom-size`} label="Atom size" min={.4} max={2} value={value.atomScale} onChange={atomScale => update({ atomScale })} />
        <SizeSlider id={`${id}-hydrogen-size`} label="Hydrogen size" min={.4} max={1.5} value={value.hydrogenScale} disabled={!value.hydrogens}
          onChange={hydrogenScale => update({ hydrogenScale })} />

      </div>
    </details>

    <details className="mol-detail">
      <summary><span>Material</span><span className="mol-summary-end"><span>{value.atomMaterial === 'soft' ? 'Soft satin' : value.atomMaterial === 'shiny' ? 'Polished' : 'High gloss'}</span><ChevronDown size={13} /></span></summary>
      <div className="mol-detail-body">
        <label className="mol-select-row" htmlFor={`${id}-material`}><span>Surface finish</span>
          <select id={`${id}-material`} value={value.atomMaterial} onChange={event => update({ atomMaterial: event.target.value as MoleculeAppearance['atomMaterial'] })}>
            <option value="shiny">Polished</option><option value="soft">Soft satin</option><option value="extra">High gloss</option>
          </select>
        </label>
      </div>
    </details>

    <details className="mol-detail">
      <summary><span>Bonds</span><span className="mol-summary-end"><span>{bondsVisible ? `${value.bondScale.toFixed(2)}×` : 'Hidden'}</span><ChevronDown size={13} /></span></summary>
      <div className="mol-detail-body">
        <Switch label="Show bonds" checked={value.bonds} onChange={bonds => update({ bonds })} />
        {(value.style === 'space-fill' || value.style === 'spheres') && <p className="mol-note">Choose ball & stick, sticks, or wireframe to show bonds.</p>}
        <fieldset className="mol-bond-controls" disabled={!bondsVisible}>
          <SizeSlider id={`${id}-bond-size`} label="Bond thickness" min={.25} max={2} value={value.bondScale} disabled={!bondsVisible} onChange={bondScale => update({ bondScale })} />
          {value.style === 'wireframe' ? <p className="mol-note">Wireframe uses fine cylindrical bonds.</p> : <>
          <div className="mol-label-row"><span>Bond shape</span></div>
          <div className="mol-segment" role="group" aria-label="Bond shape">
            <button type="button" aria-pressed={value.bondStyle === 'tapered'} onClick={() => update({ bondStyle: 'tapered' })}>Sculpted</button>
            <button type="button" aria-pressed={value.bondStyle === 'cylinder'} onClick={() => update({ bondStyle: 'cylinder' })}>Cylindrical</button>
          </div>
          </>}
          <div className="mol-label-row"><span>Bond color</span></div>
          <div className="mol-segment" role="group" aria-label="Bond color mode">
            <button type="button" aria-pressed={value.bondColorMode === 'element'} onClick={() => update({ bondColorMode: 'element' })}>Follow atoms</button>
            <button type="button" aria-pressed={value.bondColorMode === 'uniform'} onClick={() => update({ bondColorMode: 'uniform' })}>Single color</button>
          </div>
          {value.bondColorMode === 'uniform' && <label className="mol-color-row"><span>Bond tint</span>
            <input type="color" value={value.bondColor} aria-label="Uniform bond color" onChange={event => update({ bondColor: event.target.value })} />
          </label>}
        </fieldset>
      </div>
    </details>
    <div className="mol-visibility">
      <Switch label="Hydrogens" checked={value.hydrogens} onChange={hydrogens => update({ hydrogens })} />
      <Switch label="Atom labels" checked={value.labels} onChange={labels => update({ labels })} />
    </div>
  </section>;
}
