import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_DEPTH_OPACITY, depthOpacityAt, normalizeDepthOpacity } from '../src/lib/depth-opacity';
import { NativeIboRenderer } from '../src/render/NativeIboRenderer';

describe('depth opacity profiles', () => {
  it('leaves legacy scenes unchanged, clamps imported values and does not share defaults', () => {
    const legacy = normalizeDepthOpacity(undefined);
    expect(legacy).toEqual(DEFAULT_DEPTH_OPACITY);
    expect(depthOpacityAt(legacy, .9)).toBe(1);
    legacy.far = 0;
    expect(DEFAULT_DEPTH_OPACITY.far).toBe(.15);
    expect(normalizeDepthOpacity({ enabled: 'yes', near: 2, middle: -1, far: NaN, middleDepth: 0 }))
      .toEqual({ enabled: false, near: 1, middle: 0, far: .15, middleDepth: .01 });
  });
  it('interpolates both segments and supports reversed, flat and fully transparent curves', () => {
    const profile = { enabled: true, near: 1, middle: .4, far: .2, middleDepth: .25 };
    [-1,0,.125,.25,.625,1,2].forEach((t,i) => expect(depthOpacityAt(profile,t)).toBeCloseTo([1,1,.7,.4,.3,.2,.2][i]));
    expect(depthOpacityAt({...profile,near:0,middle:.5,far:1,middleDepth:.5},.8)).toBe(.8);
    expect(depthOpacityAt({...profile,near:0,middle:0,far:0},.8)).toBe(0);
  });
  function renderer() {
    const engine = Object.create(NativeIboRenderer.prototype) as NativeIboRenderer;
    Object.assign(engine, { canvas: {width:800,height:600,clientWidth:800,clientHeight:600},
      quaternion:[0,0,0,1],center:[0,0,0],pan:[0,0],halfHeight:5,fittedHalfHeight:5,cameraDistance:60,
      projection:'orthographic',perspectiveDistance:18,bounds:{min:[-3,-3,-3],max:[3,3,3]},render:vi.fn() });
    engine.setDepthOpacity({enabled:true,near:1,middle:.5,far:0,middleDepth:.5});
    return engine;
  }
  it('follows rotation while remaining independent of pan, zoom and projection', () => {
    const engine = renderer(), point = {x:0,y:0,z:1.5};
    expect(engine.opacityAt(point)).toBeCloseTo(.75);
    engine.restoreCameraState({...engine.getCameraState(),pan:[2,1],halfHeight:8});
    expect(engine.opacityAt(point)).toBeCloseTo(.75);
    engine.setProjection('perspective');
    expect(engine.opacityAt(point)).toBeCloseTo(.75);
    engine.restoreCameraState({...engine.getCameraState(),rotation:[0,1,0,0]});
    expect(engine.opacityAt(point)).toBeCloseTo(.25);
  });
  it('does not let an invisible foreground sphere intercept selection', () => {
    const engine = renderer();
    engine.setDepthOpacity({enabled:true,near:0,middle:0,far:1,middleDepth:.5});
    expect(engine.pickSphere({x:0,y:0,z:2},.5,400,300)).toBeUndefined();
    expect(engine.pickSphere({x:0,y:0,z:-2},.5,400,300)).toBeDefined();
  });
});
