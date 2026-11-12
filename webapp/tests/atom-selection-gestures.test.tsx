import { describe, expect, it, vi } from 'vitest';
import type { ForwardRefExoticComponent, ReactElement } from 'react';
import { MoleculeViewer } from '../src/components/NativeMoleculeViewer';
import { DEFAULT_MOLECULE_APPEARANCE } from '../src/lib/molecule-appearance';
import { DEFAULT_DISPLAY_PREFERENCES } from '../src/lib/display-preferences';

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return { ...react, useRef: (value: unknown) => ({ current: value }), useMemo: (create: () => unknown) => create(),
    useEffect: () => {}, useImperativeHandle: () => {} };
});

type Props = typeof MoleculeViewer extends ForwardRefExoticComponent<infer P> ? P : never;
type Pointer = { button: number; pointerId: number; clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
type View = ReactElement<{
  onPointerDown: (event: Pointer) => void; onPointerUp: (event: Pointer) => void; onPointerCancel: () => void;
  children: ReactElement<{ ref: { current: unknown } }>[];
}>;

function fixture(interactionMode: Props['interactionMode'] = 'select') {
  const onAtomPick = vi.fn();
  const component = MoleculeViewer as unknown as { render: (props: Props, ref: null) => View };
  const view = component.render({ settings: { ...DEFAULT_MOLECULE_APPEARANCE, ...DEFAULT_DISPLAY_PREFERENCES,
    isovalue: .045, surface: false, spinning: false, positiveColor: '#112233', negativeColor: '#445566' },
    theme: 'light', interactionMode, onAtomPick, onStatus: vi.fn() }, null);
  view.props.children[0].props.ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const pointer: Pointer = { button: 0, pointerId: 1, clientX: 100, clientY: 100, shiftKey: false, ctrlKey: false, metaKey: false };
  return { view, pointer, onAtomPick };
}

describe('atom selection gestures', () => {
  it('clears selection on an empty click', () => {
    const { view, pointer, onAtomPick } = fixture();
    view.props.onPointerDown(pointer); view.props.onPointerUp(pointer);
    expect(onAtomPick).toHaveBeenCalledExactlyOnceWith(-1, false);
  });

  it.each(['shiftKey', 'ctrlKey', 'metaKey'] as const)('marks %s clicks as additive', key => {
    const { view, pointer, onAtomPick } = fixture();
    const modified = { ...pointer, [key]: true };
    view.props.onPointerDown(modified); view.props.onPointerUp(modified);
    expect(onAtomPick).toHaveBeenCalledExactlyOnceWith(-1, true);
  });

  it('ignores clicks in rotate mode, drags and cancelled gestures', () => {
    const rotate = fixture('rotate');
    rotate.view.props.onPointerDown(rotate.pointer); rotate.view.props.onPointerUp(rotate.pointer);
    expect(rotate.onAtomPick).not.toHaveBeenCalled();
    const { view, pointer, onAtomPick } = fixture();
    view.props.onPointerDown(pointer); view.props.onPointerUp({ ...pointer, clientX: 105 });
    view.props.onPointerDown(pointer); view.props.onPointerCancel(); view.props.onPointerUp(pointer);
    expect(onAtomPick).not.toHaveBeenCalled();
  });
});
