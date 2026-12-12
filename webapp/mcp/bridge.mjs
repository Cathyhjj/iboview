import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { lstatSync, unlinkSync } from 'node:fs';
import { createConnection, createServer } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import { readMessage, REPLY_LIMIT, REQUEST_LIMIT, socketPath } from './client.mjs';

async function listen(port, dispatch) {
  const path = socketPath(port, true);
  const old = lstatSync(path, { throwIfNoEntry: false });
  if (old) {
    if (!old.isSocket() || old.uid !== process.getuid()) throw new Error('Unexpected IboView socket owner or file type.');
    const probe = createConnection(path);
    try {
      await once(probe, 'connect');
      throw new Error('Another IboView MCP server is active on this port.');
    } catch (error) {
      // A force-quit can leave a dead socket. Never unlink a live or replaced one.
      if (error.code !== 'ECONNREFUSED' || old.ino !== lstatSync(path).ino) throw error;
      unlinkSync(path);
    } finally {
      probe.destroy();
    }
  }
  const server = createServer({ allowHalfOpen: true }, async socket => {
    socket.on('error', () => socket.destroy());
    socket.setTimeout(35_000, () => socket.destroy());
    try {
      const result = await dispatch(await readMessage(socket, REQUEST_LIMIT));
      const body = JSON.stringify({ result });
      if (Buffer.byteLength(body) > REPLY_LIMIT) throw new Error('IboView MCP response exceeds 12 MiB.');
      socket.end(body);
    } catch (error) {
      socket.end(JSON.stringify({ error: error.message }));
    }
  });
  server.listen(path);
  await once(server, 'listening');
  return server;
}

function localOrigin({ socket, headers }) {
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(socket.remoteAddress)) return false;
  const protocol = socket.encrypted ? 'https:' : 'http:';
  return ['127.0.0.1', 'localhost', '[::1]'].some(host => {
    const url = new URL(`${protocol}//${host}:${socket.localPort}`);
    return headers.host === url.host && headers.origin === url.origin;
  });
}

function attach({ httpServer }) {
  if (!httpServer) return;
  const browsers = new WebSocketServer({ noServer: true, maxPayload: REPLY_LIMIT });
  const tabs = new Map();
  let relay;

  function dispatch({ method, sessionId, params }) {
    if (method === 'sessions') {
      return { sessions: Array.from(tabs, ([sessionId, tab]) => ({ sessionId, ...tab.summary })) };
    }
    const tab = tabs.get(sessionId);
    if (!tab || tab.ws.readyState !== WebSocket.OPEN) throw new Error('Unknown or disconnected tab. List sessions again.');
    if (tab.pending) throw new Error('A command is already running in this tab.');
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timeout = 30_000;
      const timer = setTimeout(() => finish({ error: 'IboView timed out. Check the tab state before retrying.' }), timeout);
      function finish({ result, error }) {
        clearTimeout(timer);
        tab.pending = undefined;
        if (typeof error === 'string' && error) reject(new Error(error));
        else if (!result || typeof result !== 'object' || Array.isArray(result)) reject(new Error('Invalid IboView response.'));
        else resolve(result);
      }
      tab.pending = { id, finish };
      tab.ws.send(JSON.stringify({ id, method, params, expiresAt: Date.now() + timeout }));
    });
  }

  httpServer.on('upgrade', (request, socket, head) => {
    if (request.url !== '/__iboview_mcp') {
      if (httpServer.listenerCount('upgrade') === 1) socket.destroy();
      return;
    }
    if (!localOrigin(request)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    browsers.handleUpgrade(request, socket, head, async ws => {
      ws.on('error', () => ws.terminate());
      try {
        relay ??= listen(socket.localPort, dispatch).catch(error => { relay = undefined; throw error; });
        await relay;
      } catch (error) {
        console.warn('IboView MCP unavailable:', error.message);
        ws.close(1011, 'Unable to start local MCP relay');
        return;
      }
      if (ws.readyState !== WebSocket.OPEN) return;
      const sessionId = randomUUID();
      const tab = { ws };
      tabs.set(sessionId, tab);
      ws.on('close', () => {
        tabs.delete(sessionId);
        tab.pending?.finish({ error: 'Tab disconnected. Check its state before retrying.' });
      });
      ws.on('message', data => {
        try {
          const message = JSON.parse(data.toString());
          if (message.summary) {
            const { name, formula, kind, atomCount } = message.summary;
            tab.summary = { name: String(name ?? '').slice(0, 160), formula: String(formula ?? '').slice(0, 160),
              kind: String(kind ?? '').slice(0, 16), atomCount: Number.isInteger(atomCount) ? atomCount : 0 };
          } else if (tab.pending && message.id === tab.pending.id) {
            tab.pending.finish(message);
          }
        } catch {
          ws.close(1007, 'Invalid IboView message');
        }
      });
      ws.send(JSON.stringify({ sessionId }));
    });
  });
  httpServer.on('close', () => {
    for (const ws of browsers.clients) ws.terminate();
    browsers.close();
    relay?.then(server => server.close(), () => {});
  });
}

export function iboviewBridgePlugin() {
  return { name: 'iboview-mcp', configureServer: attach, configurePreviewServer: attach };
}
