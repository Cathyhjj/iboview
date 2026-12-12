import { lstatSync, mkdirSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';

export const REQUEST_LIMIT = 1024 * 1024;
export const REPLY_LIMIT = 12 * 1024 * 1024;

export function socketPath(port, create = false) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid IboView port.');
  if (!process.getuid) throw new Error('IboView MCP requires a local Unix socket on macOS or Linux.');
  // MCP clients can strip TMPDIR when launching stdio servers.
  const directory = join(process.env.IBOVIEW_MCP_RUNTIME_DIR || '/tmp', `iboview-mcp-${process.getuid()}`);
  if (create) mkdirSync(directory, { recursive: true, mode: 0o700 });
  const stat = lstatSync(directory);
  if (!stat.isDirectory() || stat.uid !== process.getuid() || (stat.mode & 0o777) !== 0o700) {
    throw new Error('IboView MCP requires a private temporary directory owned by this user with mode 0700.');
  }
  const path = join(directory, `${port}.sock`);
  if (Buffer.byteLength(path) > 103) throw new Error('Temporary path too long for the IboView MCP socket.');
  return path;
}

// One JSON document per direction. The server still needs the writable half after EOF.
export async function readMessage(socket, limit) {
  const parts = [];
  let size = 0;
  for await (const chunk of socket.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw new Error('IboView MCP message exceeds the size limit.');
    parts.push(chunk);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}

export async function requestViewer(port, payload) {
  const hint = `Open IboView at http://127.0.0.1:${port}/ and connect the intended tab via MCP.`;
  const body = JSON.stringify(payload);
  if (Buffer.byteLength(body) > REQUEST_LIMIT) throw new Error('IboView MCP request exceeds 1 MiB.');
  let socket;
  try {
    socket = createConnection(socketPath(port));
    socket.setTimeout(35_000, () => socket.destroy(new Error('IboView timed out. Check the tab state before retrying.')));
    socket.end(body);
    const { result, error } = await readMessage(socket, REPLY_LIMIT);
    if (error) throw new Error(error);
    if (payload.method === 'sessions' && !result.sessions.length) return { sessions: [], hint };
    return result;
  } catch (error) {
    if (!['ENOENT', 'ECONNREFUSED'].includes(error.code)) throw error;
    if (payload.method === 'sessions') return { sessions: [], hint };
    throw new Error(hint);
  } finally {
    socket?.destroy();
  }
}
