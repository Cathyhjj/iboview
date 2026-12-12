import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ViewerContext } from './commands';

type Connection = { status: 'off' | 'connecting' | 'connected' | 'error'; sessionId?: string };

export function useMcp(context: ViewerContext) {
  const enabled = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) && window.top === window;
  const current = useRef(context);
  useLayoutEffect(() => { current.current = context; });
  const [connection, setConnection] = useState<Connection>({ status: 'off' });
  const socket = useRef<WebSocket | null>(null);
  const [pending, setPending] = useState<{ resolve: () => void }>();
  // A command can finish before React commits the scene and the viewer rebuilds its meshes.
  useEffect(() => {
    if (pending && !context.busy && context.renderStatus !== 'loading') {
      pending.resolve();
      setPending(undefined);
    }
  }, [pending, context.busy, context.renderStatus]);

  const { scene } = context;
  useEffect(() => {
    const ws = socket.current;
    if (connection.status === 'connected' && ws?.readyState === WebSocket.OPEN && scene) {
      ws.send(JSON.stringify({ summary: {
        name: scene.name, kind: scene.kind, formula: scene.formula, atomCount: scene.structure.atoms.length,
      } }));
    }
  }, [connection, scene]);

  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!enabled || !active) return;
    const controller = new AbortController();
    const { signal } = controller;
    const close = (status: 'off' | 'error') => {
      controller.abort();
      socket.current?.close();
      socket.current = null;
      setPending(undefined);
      setConnection({ status });
      setActive(false);
    };
    const onHide = () => close('off');
    window.addEventListener('pagehide', onHide);
    let greetingTimeout: number | undefined;

    async function connect() {
      const { createDispatcher } = await import('./commands');
      if (signal.aborted) return;
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/__iboview_mcp`);
      socket.current = ws;
      const dispatch = createDispatcher(() => current.current, () => new Promise(resolve => setPending({ resolve })), signal);
      // A suspended tab can defer the open event until after an earlier timer is due.
      ws.onopen = () => {
        if (!signal.aborted) greetingTimeout = window.setTimeout(() => close('error'), 30_000);
      };
      ws.onclose = () => { if (!signal.aborted) close('error'); };
      let connected = false;
      ws.onmessage = async event => {
        if (signal.aborted) return;
        let id: string | undefined;
        try {
          const message = JSON.parse(event.data);
          if (!connected && typeof message.sessionId === 'string') {
            connected = true;
            window.clearTimeout(greetingTimeout);
            setConnection({ status: 'connected', sessionId: message.sessionId });
            return;
          }
          if (!connected || typeof message.id !== 'string') throw new Error('Invalid MCP message.');
          id = message.id;
          if (!Number.isFinite(message.expiresAt)) throw new Error('Restart the IboView server to update the MCP connection.');
          const result = await dispatch(message.method, message.params, message.expiresAt);
          if (!signal.aborted && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ id, result }));
        } catch (cause) {
          if (signal.aborted) return;
          if (!id) close('error');
          else if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({
            id, error: cause instanceof Error ? cause.message : 'IboView command failed.',
          }));
        }
      };
    }
    connect().catch(() => { if (!signal.aborted) close('error'); });
    return () => {
      controller.abort();
      window.clearTimeout(greetingTimeout);
      window.removeEventListener('pagehide', onHide);
      socket.current?.close();
      socket.current = null;
    };
  }, [enabled, active]);

  return enabled ? {
    ...connection,
    onConnect: () => { setConnection({ status: 'connecting' }); setActive(true); },
    onDisconnect: () => { setActive(false); setConnection({ status: 'off' }); setPending(undefined); },
  } : null;
}
