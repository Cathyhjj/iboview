// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { useMcp } from '../src/mcp/useMcp';
import type { ViewerContext } from '../src/mcp/commands';

vi.mock('../src/mcp/commands', () => ({ createDispatcher: () => vi.fn() }));

it('waits for a suspended tab to open the socket before timing the greeting', async () => {
  let socket: TestSocket | undefined;
  class TestSocket {
    static OPEN = 1;
    readyState = 0;
    close = vi.fn();
    onopen?: () => void;
    onmessage?: (event: { data: string }) => void;
    constructor() { socket = this; }
  }
  vi.stubGlobal('location', new URL('http://127.0.0.1:5173/'));
  vi.stubGlobal('WebSocket', TestSocket);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  let control: ReturnType<typeof useMcp>;
  function Tab() {
    control = useMcp({ busy: false, renderStatus: 'ready' } as ViewerContext);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  try {
    await act(async () => root.render(<Tab />));
    expect(socket).toBeUndefined();
    await act(async () => control!.onConnect());
    await vi.dynamicImportSettled();
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(socket!.close).not.toHaveBeenCalled();
    await act(async () => {
      socket!.readyState = TestSocket.OPEN;
      socket!.onopen!();
      socket!.onmessage!({ data: JSON.stringify({ sessionId: 'test-tab' }) });
    });
    await act(async () => { vi.advanceTimersByTime(31000); });
    expect(control!).toMatchObject({ status: 'connected', sessionId: 'test-tab' });
    await act(async () => { window.dispatchEvent(new Event('pagehide')); });
    expect(control!.status).toBe('off');
    expect(socket!.close).toHaveBeenCalledOnce();
  } finally {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
