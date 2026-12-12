import { describe, expect, it, vi } from 'vitest';
import type { ForwardRefExoticComponent, ReactElement } from 'react';
import { MoleculeViewer } from '../src/components/NativeMoleculeViewer';
import { defaultMoleculeSettings } from '../src/lib/molecule-defaults';

vi.mock('react', async importOriginal => {
  const react = await importOriginal<typeof import('react')>();
  return {
    ...react,
    useRef: (value: unknown) => ({ current: value }),
    useMemo: (create: () => unknown) => create(),
    useEffect: () => {},
    useImperativeHandle: () => {},
  };
});

type Props = typeof MoleculeViewer extends ForwardRefExoticComponent<infer P> ? P : never;
type Pointer = { button: number; pointerId: number; clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean };
type CanvasElement = ReactElement<{ ref: { current: unknown } }>;
type ViewElement = ReactElement<{
  onPointerDown: (event: Pointer) => void;
  onPointerUp: (event: Pointer) => void;
  onPointerCancel: () => void;
  children: CanvasElement[];
}>;

function fixture(interactionMode: Props['interactionMode'] = 'select') {
  let selection = [0, 1];
  const onAtomPick = vi.fn((index: number, additive: boolean) => {
    if (index < 0 && !additive) selection = [];
  });
  const component = MoleculeViewer as unknown as { render: (props: Props, ref: null) => ViewElement };
  const view = component.render({ settings: defaultMoleculeSettings().settings, theme: 'light', interactionMode,
    selectedAtoms: selection, onAtomPick, onStatus: vi.fn() }, null);
  view.props.children[0].props.ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0 }) };
  const pointer: Pointer = { button: 0, pointerId: 1, clientX: 100, clientY: 100, shiftKey: false, ctrlKey: false, metaKey: false };
  return { view, pointer, onAtomPick, selection: () => selection };
}

describe('empty-canvas selection gestures', () => {
  it('clears selection after an unmodified click in select mode', () => {
    const { view, pointer, onAtomPick, selection } = fixture();
    view.props.onPointerDown(pointer);
    view.props.onPointerUp(pointer);
    expect(onAtomPick).toHaveBeenCalledExactlyOnceWith(-1, false);
    expect(selection()).toEqual([]);
  });

  it.each(['shiftKey', 'ctrlKey', 'metaKey'] as const)('preserves selection on an empty %s click', modifier => {
    const { view, pointer, selection } = fixture();
    const modified = { ...pointer, [modifier]: true };
    view.props.onPointerDown(modified);
    view.props.onPointerUp(modified);
    expect(selection()).toEqual([0, 1]);
  });

  it.each(['rotate', 'measure'] as const)('preserves selection on an empty click in %s mode', mode => {
    const { view, pointer, selection } = fixture(mode);
    view.props.onPointerDown(pointer);
    view.props.onPointerUp(pointer);
    expect(selection()).toEqual([0, 1]);
  });

  it('does not turn a drag or a cancelled gesture into a deselection', () => {
    const { view, pointer, onAtomPick } = fixture();
    view.props.onPointerDown(pointer);
    view.props.onPointerUp({ ...pointer, clientX: pointer.clientX + 5 });
    view.props.onPointerDown(pointer);
    view.props.onPointerCancel();
    view.props.onPointerUp(pointer);
    expect(onAtomPick).not.toHaveBeenCalled();
  });
});
