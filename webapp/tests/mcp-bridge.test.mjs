import { once } from 'node:events';
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iboviewBridgePlugin } from '../mcp/bridge.mjs';
import { requestViewer, socketPath } from '../mcp/client.mjs';

describe.skipIf(!process.getuid)('IboView local tab relay', () => {
  let directory, httpServer, port, origin;
  const clients = new Set();
  const call = payload => requestViewer(port, payload);
  const sessions = () => call({ method: 'sessions' });
  const message = async ws => JSON.parse((await once(ws, 'message'))[0]);

  async function connect(options = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/__iboview_mcp`, { origin, ...options });
    clients.add(ws);
    const { sessionId } = await message(ws);
    return { ws, sessionId };
  }

  beforeEach(async () => {
    directory = mkdtempSync(join(tmpdir(), 'ibo-'));
    vi.stubEnv('IBOVIEW_MCP_RUNTIME_DIR', directory);
    httpServer = createServer();
    iboviewBridgePlugin().configureServer({ httpServer });
    httpServer.listen(0, '127.0.0.1');
    await once(httpServer, 'listening');
    port = httpServer.address().port;
    origin = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    vi.useRealTimers();
    for (const ws of clients) ws.terminate();
    clients.clear();
    httpServer.close();
    await once(httpServer, 'close');
    vi.unstubAllEnvs();
    rmSync(directory, { recursive: true, force: true });
  });

  it('only starts after a same-origin browser opts in', async () => {
    expect(await sessions()).toMatchObject({ sessions: [], hint: expect.stringContaining(origin) });
    await expect(connect({ origin: undefined })).rejects.toThrow('403');
    await expect(connect({ origin: 'https://example.org' })).rejects.toThrow('403');
    await expect(connect({ origin: `http://example.org:${port}`, headers: { host: `example.org:${port}` } })).rejects.toThrow('403');
    expect(() => socketPath(port)).toThrow(/ENOENT/);
    await connect();
    expect(statSync(dirname(socketPath(port))).mode & 0o777).toBe(0o700);
  });

  it('routes by session and request IDs, limits summaries, and rejects conflicting commands', async () => {
    const [a, b] = await Promise.all([connect(), connect()]);
    const summary = { name: 'Water', formula: 'H2O', atomCount: 3, kind: 'xyz' };
    b.ws.send(JSON.stringify({ summary: { ...summary, sessionId: a.sessionId, xyz: 'excluded' } }));
    await vi.waitFor(async () => expect((await sessions()).sessions).toContainEqual({ ...summary, sessionId: b.sessionId }));
    const command = { method: 'measure', params: { atomIds: [1, 2] } };
    await expect(call(command)).rejects.toThrow(/Unknown/);
    const reply = call({ ...command, sessionId: b.sessionId });
    const request = await message(b.ws);
    expect(request).toEqual({ ...command, id: expect.any(String), expiresAt: expect.any(Number) });
    b.ws.send(JSON.stringify({ id: 'stale', result: 'wrong' }));
    a.ws.send(JSON.stringify({ id: request.id, result: 'wrong' }));
    await expect(call({ ...command, sessionId: b.sessionId })).rejects.toThrow(/already running/);
    b.ws.send(JSON.stringify({ id: request.id, result: { distance: 0.95 } }));
    expect(await reply).toEqual({ distance: 0.95 });
    const invalid = call({ ...command, sessionId: b.sessionId });
    b.ws.send(JSON.stringify({ id: (await message(b.ws)).id, error: 'Out of range' }));
    await expect(invalid).rejects.toThrow('Out of range');
  });

  it('clears pending work and removes a disconnected tab', async () => {
    const { ws, sessionId } = await connect();
    const command = { method: 'get_state', sessionId };
    const result = call(command);
    await message(ws);
    ws.close();
    await expect(result).rejects.toThrow(/disconnected/);
    await expect(call(command)).rejects.toThrow(/Unknown/);
    expect((await sessions()).sessions).toEqual([]);
  });

  it('ignores late answers and returns a multi-chunk preview after timeout', async () => {
    const { ws, sessionId } = await connect();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const first = call({ method: 'get_state', sessionId });
    const late = await message(ws);
    vi.advanceTimersByTime(30_001);
    await expect(first).rejects.toThrow(/timed out/);
    const preview = call({ method: 'preview', sessionId });
    const { id } = await message(ws);
    ws.send(JSON.stringify({ id: late.id, result: { name: 'stale' } }));
    const png = 'a'.repeat(2 * 1024 * 1024);
    ws.send(JSON.stringify({ id, result: { png } }));
    expect((await preview).png).toBe(png);
  });

  it('rejects oversized requests and insecure socket directories', async () => {
    await expect(call({ method: 'get_state', params: 'x'.repeat(1024 * 1024) })).rejects.toThrow(/1 MiB/);
    const path = socketPath(port, true);
    expect((await sessions()).sessions).toEqual([]);
    chmodSync(dirname(path), 0o755);
    await expect(sessions()).rejects.toThrow(/0700/);
    expect(() => socketPath(port, true)).toThrow(/0700/);
    expect(existsSync(path)).toBe(false);
  });
});
