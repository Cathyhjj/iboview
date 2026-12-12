import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraState } from '../src/lib/camera-state';
import { NativeIboRenderer } from '../src/render/NativeIboRenderer';

function cameraFixture() {
  const renderer = Object.create(NativeIboRenderer.prototype) as NativeIboRenderer;
  const render = vi.fn();
  Object.assign(renderer, {
    canvas: { width: 800, height: 600, clientWidth: 800, clientHeight: 600 },
    quaternion: [0, 0, 0, 1], center: [0, 0, 0], pan: [0, 0],
    halfHeight: 5, fittedHalfHeight: 5, cameraDistance: 60,
    projection: 'orthographic', perspectiveDistance: 18,
    bounds: { min: [-3, -3, -3], max: [3, 3, 3] },
    frame: 0, lastTime: 0, spinning: false, destroyed: false, contextLost: false,
    render,
  });
  return { renderer, render };
}

afterEach(() => vi.unstubAllGlobals());

describe('renderer camera state', () => {
  it('switches projection while retaining the focal plane, orientation and zoom', () => {
    const { renderer } = cameraFixture();
    const original = renderer.getCameraState(), changed = vi.fn();
    renderer.setCameraChangeListener(changed);
    const focalPoint = renderer.project({ x: 1, y: 1, z: 0 });
    renderer.setProjection('perspective');
    expect(changed).toHaveBeenCalledOnce();
    expect(renderer.project({ x: 1, y: 1, z: 0 })).toEqual(focalPoint);
    expect(renderer.project({ x: 1, y: 1, z: 6 })[0] - 400).toBeCloseTo((focalPoint[0] - 400) * 1.5);
    expect(renderer.project({ x: 1, y: 1, z: -6 })[0] - 400).toBeCloseTo((focalPoint[0] - 400) * .75);
    expect(renderer.getCameraState()).toEqual({ ...original, projection: 'perspective', perspectiveDistance: 18 });
    renderer.setProjection('orthographic');
    expect(renderer.getCameraState()).toEqual(original);
    expect(renderer.project({ x: 1, y: 1, z: 6 })).toEqual(focalPoint);
  });

  it.each(['orthographic', 'perspective'] as const)('matches GPU projection for rotated and panned %s labels', projection => {
    const { renderer } = cameraFixture();
    renderer.restoreCameraState({ ...renderer.getCameraState(), projection, perspectiveDistance: 18,
      rotation: [0, .6, 0, .8], pan: [.7, -.4], center: [1, -2, 3] });
    const { view, projection: matrix } = (renderer as unknown as { matrices(): { view: Float32Array; projection: Float32Array } }).matrices();
    const transform = (m: Float32Array, p: number[]) => [0,1,2,3].map(row => p.reduce((sum,n,column) => sum + n*m[column*4+row], 0));
    const point = { x: 2, y: 3, z: -1 }, clip = transform(matrix, transform(view, [point.x, point.y, point.z, 1]));
    const expected = [(clip[0]/clip[3]+1)*400, (1-clip[1]/clip[3])*300];
    const actual = renderer.project(point);
    actual.forEach((n,i)=>expect(n).toBeCloseTo(expected[i], 4));
  });

  it('picks the front sphere using an off-axis perspective ray and omits clipped points', () => {
    const { renderer } = cameraFixture(); renderer.setProjection('perspective');
    const front = {x:3,y:1,z:3}, back = {x:4.5,y:1.5,z:-4.5};
    const [x,y] = renderer.project(front);
    const first = renderer.pickSphere(front,.8,x,y), second = renderer.pickSphere(back,1.5,x,y);
    expect(first).toBeCloseTo(Math.hypot(3,1,15)-.8);
    expect(first!).toBeLessThan(second!);
    expect(renderer.pickSphere(front,.8,0,0)).toBeUndefined();
    for (const z of [18,19,-19]) {
      expect(renderer.project({x:0,y:0,z}).every(Number.isNaN)).toBe(true);
      expect(renderer.pickSphere({x:0,y:0,z},.01,400,300)).toBeUndefined();
    }
  });

  it('retains perspective distance during aspect-ratio reframing and legacy restore resets projection', () => {
    const { renderer } = cameraFixture(); renderer.setProjection('perspective');
    const camera = renderer.getCameraState();
    renderer.restoreCameraState({...camera, halfHeight:camera.halfHeight*2, fittedHalfHeight:camera.fittedHalfHeight*2});
    expect(renderer.getCameraState().perspectiveDistance).toBe(18);
    const {projection: _projection, perspectiveDistance: _distance, ...legacy} = camera;
    renderer.restoreCameraState(legacy);
    expect(renderer.getCameraState()).toEqual(legacy);
  });
  it('returns independent snapshots and restores the complete projected view without notifying', () => {
    const { renderer, render } = cameraFixture();
    const changed = vi.fn();
    renderer.setCameraChangeListener(changed);
    const input: CameraState = {
      rotation: [0, 0, 1, 0], center: [1, -2, 3], pan: [0.4, -0.7],
      halfHeight: 3, fittedHalfHeight: 7, cameraDistance: 90,
    };
    expect(renderer.restoreCameraState(input)).toBe(true);
    expect(render).toHaveBeenCalledOnce();
    expect(changed).not.toHaveBeenCalled();
    const snapshot = renderer.getCameraState();
    expect(snapshot).toEqual(input);
    expect(snapshot.rotation).not.toBe(input.rotation);
    expect(snapshot.center).not.toBe(input.center);
    expect(snapshot.pan).not.toBe(input.pan);
    const next = cameraFixture().renderer;
    expect(next.restoreCameraState(snapshot)).toBe(true);
    expect(next.project({ x: 2, y: 3, z: -1 })).toEqual(renderer.project({ x: 2, y: 3, z: -1 }));
    input.rotation[0] = 0.5;
    input.center[0] = 20;
    input.pan[0] = 30;
    snapshot.rotation[1] = 0.8;
    snapshot.center[1] = 40;
    snapshot.pan[1] = 50;
    expect(renderer.getCameraState()).toEqual(next.getCameraState());
  });

  it('rejects invalid state atomically without rendering or notifying', () => {
    const { renderer, render } = cameraFixture();
    const changed = vi.fn();
    renderer.setCameraChangeListener(changed);
    const original = renderer.getCameraState();
    for (const state of [null, {}, { ...original, halfHeight: 0 }, { ...original, rotation: [0, 0, 0, 0] }, { ...original, pan: [NaN, 0] }]) {
      expect(renderer.restoreCameraState(state)).toBe(false);
      expect(renderer.getCameraState()).toEqual(original);
    }
    expect(render).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
  });

  it('keeps fitting silent and reports the completed fit-and-orient view', () => {
    const { renderer, render } = cameraFixture();
    const changed = vi.fn(() => renderer.getCameraState());
    renderer.setCameraChangeListener(changed);
    renderer.fit({ min: [-2, -3, -4], max: [8, 5, 2] });
    expect(changed).not.toHaveBeenCalled();
    expect(render).not.toHaveBeenCalled();
    renderer.orient('top');
    expect(changed).toHaveBeenCalledOnce();
    expect(render).toHaveBeenCalledOnce();
    const state = changed.mock.results[0].value as CameraState;
    expect(state.center).toEqual([3, 1, -1]);
    expect(state.rotation).toEqual([0, 0, 0, 1]);
    expect(state.pan).toEqual([0, 0]);
    expect(state.halfHeight).toBe(state.fittedHalfHeight);
    renderer.orient('side');
    expect(changed).toHaveBeenCalledTimes(2);
    expect(renderer.getCameraState().rotation[0]).toBeCloseTo(Math.SQRT1_2);
  });

  it('reports zoom changes within the saved fit bounds and supports removing the listener', () => {
    const { renderer } = cameraFixture();
    const changed = vi.fn();
    renderer.setCameraChangeListener(changed);
    renderer.zoom(2);
    expect(renderer.getCameraState().halfHeight).toBe(2.5);
    expect(changed).toHaveBeenCalledOnce();
    for (const factor of [0, -1, NaN, Infinity, 1]) renderer.zoom(factor);
    expect(changed).toHaveBeenCalledOnce();
    renderer.zoom(Number.MAX_VALUE);
    expect(renderer.getCameraState().halfHeight).toBe(5 / 30);
    renderer.zoom(Number.MAX_VALUE);
    expect(changed).toHaveBeenCalledTimes(2);
    renderer.zoom(Number.MIN_VALUE);
    expect(renderer.getCameraState().halfHeight).toBe(100);
    expect(changed).toHaveBeenCalledTimes(3);
    renderer.setCameraChangeListener();
    renderer.zoom(2);
    renderer.orient('default');
    expect(changed).toHaveBeenCalledTimes(3);
  });

  it('reports spin rotation frames while leaving initial and pointer-paused frames silent', () => {
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextId = 1;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, callback);
      return id;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => callbacks.delete(id));
    const advance = (time: number) => {
      const [id, callback] = callbacks.entries().next().value!;
      callbacks.delete(id);
      callback(time);
    };
    const { renderer } = cameraFixture();
    const changed = vi.fn();
    renderer.setCameraChangeListener(changed);
    renderer.setSpinning(true);
    advance(100);
    expect(changed).not.toHaveBeenCalled();
    advance(116);
    expect(changed).toHaveBeenCalledOnce();
    const rotating = renderer.getCameraState();
    expect(rotating.rotation[1]).toBeGreaterThan(0);
    expect(Math.hypot(...rotating.rotation)).toBeCloseTo(1);
    Object.assign(renderer, { pointer: { id: 1, x: 10, y: 20, pan: false } });
    advance(132);
    expect(renderer.getCameraState()).toEqual(rotating);
    expect(changed).toHaveBeenCalledOnce();
    Object.assign(renderer, { pointer: undefined });
    advance(148);
    expect(changed).toHaveBeenCalledTimes(2);
    renderer.setSpinning(false);
    expect(callbacks.size).toBe(0);
  });
});

describe('renderer disposal', () => {
  it('loses its graphics context when released', () => {
    const { renderer } = cameraFixture();
    const loseContext = vi.fn();
    const destroy = vi.spyOn(renderer, 'destroy').mockImplementation(() => {});
    Object.assign(renderer, { gl: { getExtension: vi.fn(() => ({ loseContext })) } });
    renderer.releaseContext();
    expect(destroy).toHaveBeenCalledOnce();
    expect(loseContext).toHaveBeenCalledOnce();
  });
});
