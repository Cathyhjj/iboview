import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe.skipIf(!process.getuid)('IboView MCP over stdio', () => {
  const client = new Client({ name: 'iboview-test', version: '1.0.0' });
  const call = (method, args = {}) => client.callTool({ name: 'iboview_' + method, arguments: args });
  const port = '15173';
  const origin = 'http://127.0.0.1:' + port;
  const sessionId = randomUUID();
  let directory;

  beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'ibo-stdio-'));
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('../mcp/server.mjs', import.meta.url)), '--port', port],
      env: { IBOVIEW_MCP_RUNTIME_DIR: directory },
    }));
  });

  afterAll(async () => {
    await client.close();
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  it('advertises strict input schemas and distinguishes reads, edits and scene replacements', async () => {
    expect(client.getServerVersion().name).toBe('iboview');
    expect(client.getServerCapabilities().tools).toBeDefined();
    expect(client.getInstructions()).toContain('iboview_sessions');
    const reads = ['sessions', 'get_state', 'list_atoms', 'measure', 'coordination', 'preview'];
    const edits = ['set_orbital', 'set_frame', 'select_atoms', 'style_atoms', 'set_view', 'set_appearance'];
    const replacements = ['load_example', 'load_structure'];
    const { tools } = await client.listTools();
    expect(tools.map(tool => tool.name).sort()).toEqual(
      [...reads, ...edits, ...replacements].map(method => 'iboview_' + method).sort(),
    );
    for (const { name, inputSchema, annotations } of tools) {
      const method = name.slice('iboview_'.length);
      expect(annotations).toMatchObject({
        readOnlyHint: reads.includes(method), destructiveHint: replacements.includes(method), openWorldHint: false,
      });
      expect(inputSchema).toMatchObject({ type: 'object', additionalProperties: false });
      const required = inputSchema.required ?? [];
      expect(required.includes('sessionId')).toBe(method !== 'sessions');
      expect(required.includes('expectedRevision')).toBe(!reads.includes(method));
    }
  });

  it('returns connection guidance as both structured data and text when no tabs are available', async () => {
    const result = await call('sessions');
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({ sessions: [], hint: expect.stringContaining(origin) });
    expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
  });

  it('rejects invalid arguments before attempting to reach a tab', async () => {
    for (const [method, args] of [
      ['sessions', { sessionId }],
      ['get_state', { sessionId: 'invalid' }],
      ['measure', { sessionId, atomIds: [0, 1] }],
      ['list_atoms', { sessionId, limit: 101 }],
      ['load_example', { sessionId, example: 'benzene' }],
      ['load_structure', { sessionId, expectedRevision: randomUUID(), format: 'xyz', text: 'x', path: 'file.xyz' }],
    ]) {
      const result = await call(method, args);
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain('Invalid arguments');
    }
  });

  it('reports a missing viewer as a tool error and keeps the connection usable', async () => {
    const result = await call('get_state', { sessionId });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(origin);
    expect(result.content[0].text).not.toContain(directory);
    expect((await call('sessions')).structuredContent.sessions).toEqual([]);
  });
});
