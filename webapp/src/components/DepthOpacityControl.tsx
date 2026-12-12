import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { DEFAULT_DEPTH_OPACITY, normalizeDepthOpacity, type DepthOpacityProfile } from '../lib/depth-opacity';
import './depth-opacity.css';

const LEFT = 32, TOP = 12, WIDTH = 224, HEIGHT = 112;
const names = ['near', 'middle', 'far'] as const;
export function DepthOpacityControl({ value, onChange, onPreview }: {
  value: DepthOpacityProfile;
  onChange: (value: DepthOpacityProfile) => void;
  onPreview: (value: DepthOpacityProfile) => void;
}) {
  const [draft, setDraft] = useState(value);
  const latest = useRef(value);
  const drag = useRef<{ id: number; point: number; x: number; y: number; width: number; height: number; start: DepthOpacityProfile } | undefined>(undefined);
  useEffect(() => { latest.current = value; setDraft(value); }, [value]);
  function update(next: DepthOpacityProfile, preview = false) {
    latest.current = next; setDraft(next);
    if (preview) onPreview(next); else onChange(next);
  }
  function start(event: PointerEvent<SVGSVGElement>) {
    if (!draft.enabled || event.button !== 0 || drag.current) return;
    const point = (event.target as SVGElement).dataset.point;
    if (point === undefined) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    drag.current = { id: event.pointerId, point: Number(point), x: event.clientX, y: event.clientY,
      width: bounds.width, height: bounds.height, start: latest.current };
    event.currentTarget.setPointerCapture(event.pointerId); event.preventDefault();
  }
  function move(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const key = names[active.point];
    update(normalizeDepthOpacity({ ...active.start,
      [key]: active.start[key] - (event.clientY - active.y) * 156 / active.height / HEIGHT,
      middleDepth: active.start.middleDepth + (active.point === 1 ? (event.clientX - active.x) * 280 / active.width / WIDTH : 0),
    }), true);
  }
  function finish(event: PointerEvent<SVGSVGElement>) {
    if (!drag.current || drag.current.id !== event.pointerId) return;
    drag.current = undefined;
    onChange(latest.current);
  }
  function keyDown(event: KeyboardEvent<SVGCircleElement>, index: number) {
    if (!draft.enabled || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? .1 : .01, key = names[index];
    update(normalizeDepthOpacity({ ...draft,
      [key]: event.key === 'Home' ? 0 : event.key === 'End' ? 1 : draft[key] + (event.key === 'ArrowUp' ? step : event.key === 'ArrowDown' ? -step : 0),
      middleDepth: draft.middleDepth + (index === 1 ? event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0 : 0),
    }));
  }
  const points = [[LEFT, TOP + (1 - draft.near) * HEIGHT],
    [LEFT + draft.middleDepth * WIDTH, TOP + (1 - draft.middle) * HEIGHT],
    [LEFT + WIDTH, TOP + (1 - draft.far) * HEIGHT]];
  const line = points.map(point => point.join(',')).join(' ');
  return <section className="object-tools depth-opacity-control">
    <label className="tool-row depth-opacity-heading"><span>Depth opacity</span><input type="checkbox" aria-label="Enable depth opacity" checked={draft.enabled}
      onChange={event => update({ ...draft, enabled: event.target.checked })} /></label>
    <p className="tool-note">Drag the line or its points. Near → far follows your view as you rotate.</p>
    <svg className="depth-opacity-graph" viewBox="0 0 280 156" aria-label="Depth opacity profile" role="group" data-enabled={draft.enabled}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      {[0, .5, 1].map(t => <line key={t} className="depth-grid" x1={LEFT} x2={LEFT + WIDTH} y1={TOP + t * HEIGHT} y2={TOP + t * HEIGHT} />)}
      <text x="26" y={TOP + 4} textAnchor="end">100</text><text x="26" y={TOP + HEIGHT + 4} textAnchor="end">0</text>
      <text x={LEFT} y="147">Near</text><text x={LEFT + WIDTH} y="147" textAnchor="end">Far</text>
      <polygon className="depth-fill" points={`${LEFT},${TOP + HEIGHT} ${line} ${LEFT + WIDTH},${TOP + HEIGHT}`} />
      <polyline className="depth-line" points={line} />
      <polyline className="depth-line-hit" points={line} data-point="1" />
      {points.map(([x, y], index) => <g key={index}>
        <circle className="depth-handle-hit" cx={x} cy={y} r="12" data-point={index} />
        <circle className="depth-handle" cx={x} cy={y} r="5" data-point={index} tabIndex={draft.enabled ? 0 : -1}
          role="slider" aria-label={`${names[index]} depth opacity`} aria-disabled={!draft.enabled} aria-valuemin={0} aria-valuemax={100}
          aria-valuenow={Math.round(draft[names[index]] * 100)} aria-valuetext={`${Math.round(draft[names[index]] * 100)}% opacity${index === 1 ? ` at ${Math.round(draft.middleDepth * 100)}% depth` : ''}`}
          onKeyDown={event => keyDown(event, index)} />
      </g>)}
    </svg>
    <div className="depth-values">{names.map(key => <label key={key}>{key}<input type="number" aria-label={`${key} opacity percent`} min="0" max="100" step="1" disabled={!draft.enabled}
      value={Math.round(draft[key] * 100)} onChange={event => update(normalizeDepthOpacity({ ...draft, [key]: event.target.valueAsNumber / 100 }))} /></label>)}</div>
    <label className="tool-row">Middle depth (%)<input className="depth-number" type="number" aria-label="Middle depth percent" min="1" max="99" step="1" disabled={!draft.enabled}
      value={Math.round(draft.middleDepth * 100)} onChange={event => update(normalizeDepthOpacity({ ...draft, middleDepth: event.target.valueAsNumber / 100 }))} /></label>
    <div className="depth-reset"><span>Opacity multiplier (%)</span><button className="tool-button" onClick={() => update({ ...DEFAULT_DEPTH_OPACITY, enabled: draft.enabled })}>Reset curve</button></div>
    <p className="tool-note">100% keeps the object's opacity; 0% makes it transparent. Element colors and gradients stay intact.</p>
  </section>;
}
