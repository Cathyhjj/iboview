import { describe, expect, it, vi } from 'vitest';
import { NativeIboRenderer } from '../src/render/NativeIboRenderer';

function fixture(enabled: boolean) {
  const methods = ['viewport','activeTexture','bindTexture','disable','enable','depthMask','depthFunc','cullFace','frontFace',
    'bindFramebuffer','clearColor','clearDepth','clear','blitFramebuffer','blendFuncSeparate','useProgram','uniform1i','uniform1f','uniform3f',
    'bindVertexArray','drawArrays','texParameteri'];
  const constants = ['TEXTURE0','TEXTURE_2D','BLEND','DEPTH_TEST','LESS','GEQUAL','CULL_FACE','BACK','CCW','FRAMEBUFFER','READ_FRAMEBUFFER',
    'DRAW_FRAMEBUFFER','COLOR_BUFFER_BIT','DEPTH_BUFFER_BIT','NEAREST','SRC_ALPHA','ONE_MINUS_SRC_ALPHA','ONE','ONE_MINUS_DST_ALPHA',
    'TRIANGLES','TEXTURE_MIN_FILTER','TEXTURE_MAG_FILTER','LINEAR'];
  const gl = Object.fromEntries([...methods.map(name=>[name,vi.fn()]),...constants.map(name=>[name,name])]) as Record<string, any>;
  const engine = Object.create(NativeIboRenderer.prototype) as NativeIboRenderer;
  const programs = Object.fromEntries(['opaqueProgram','peelProgram','depthOpacityProgram','combineProgram','antialiasProgram'].map(name=>[name,{handle:name}]));
  const draw = vi.fn();
  Object.assign(engine, {...programs,gl,canvas:{width:800,height:600},resize:vi.fn(),draw,uniform:(_p:unknown,name:string)=>name,
    depthRange:()=>[10,20],quad:{vao:'quad',count:6},targets:[{framebuffer:'first',color:'first-color',depth:'first-depth'},
      {framebuffer:'second',color:'second-color',depth:'second-depth'},{framebuffer:'accumulation',color:'accumulated'}],
    opaque:{count:3,vao:'atoms'},transparent:{count:6,vao:'orbital'},auxiliary:{count:9,vao:'polyhedron'},
    opacity:.55,auxiliaryOpacity:.3,background:[1,1,1]});
  engine.setDepthOpacity({enabled});
  return {engine,gl,draw,programs};
}
describe('depth-opacity rendering and export routing', () => {
  it('preserves the existing opaque seed and 12 back-to-front layers when disabled', () => {
    const {engine,gl,draw,programs} = fixture(false); engine.render();
    expect(draw.mock.calls[0].slice(1)).toEqual([programs.opaqueProgram,false]);
    expect(draw.mock.calls.filter(call=>call[1]===programs.peelProgram)).toHaveLength(24);
    expect(gl.depthFunc).toHaveBeenCalledWith(gl.GEQUAL);
    expect(gl.blendFuncSeparate).toHaveBeenCalledWith(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    expect(gl.uniform1i).toHaveBeenCalledWith('CompositeBackground',0);
  });
  it.each([false,true])('peels atoms with their own material and accumulates nearest layers for transparent export=%s', transparentBackground => {
    const {engine,gl,draw,programs} = fixture(true); engine.render({transparentBackground});
    expect(draw.mock.calls.every(call=>call[1]===programs.depthOpacityProgram)).toBe(true);
    expect(draw.mock.calls.filter(call=>call[2]===false)).toHaveLength(32);
    expect(draw.mock.calls.filter(call=>call[4]===true)).toHaveLength(32);
    expect(gl.clearDepth.mock.calls[0]).toEqual([0]);
    expect(gl.clearColor.mock.calls.every((call: number[])=>call.every(n=>n===0))).toBe(true);
    expect(gl.depthFunc).not.toHaveBeenCalledWith(gl.GEQUAL);
    expect(gl.blendFuncSeparate).toHaveBeenCalledWith(gl.ONE_MINUS_DST_ALPHA,gl.ONE,gl.ONE_MINUS_DST_ALPHA,gl.ONE);
    expect(gl.uniform1i).toHaveBeenCalledWith('FrontToBack',1);
    expect(gl.uniform1i).toHaveBeenCalledWith('CompositeBackground',1);
    expect(gl.uniform1i).toHaveBeenCalledWith('TransparentBackground',Number(transparentBackground));
  });
});
