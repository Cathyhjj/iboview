import { parseArgs } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { requestViewer } from './client.mjs';
import { commands } from './tools.mjs';

const { values } = parseArgs({ options: { port: { type: 'string', default: '5173' } } });
const port = Number(values.port);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Expected a local port from 1 to 65535.');

const descriptions = {
  sessions: 'List IboView tabs explicitly connected on this machine. Match the session ID in the MCP dialog before choosing a tab.',
  get_state: 'Read current structure summary, orbital IDs, display, camera, selection, render status, revision and capabilities. Check capabilities before using optional controls.',
  list_atoms: 'Page through Cartesian coordinates in Å, including hidden atoms, in the current frame or displayed supercell. IDs start at 1. Offset starts at 0 after element filtering. Limit defaults to 100.',
  measure: 'Measure a distance (two distinct IDs) or angle at the middle atom (three). Uses displayed Cartesian positions without periodic wrapping.',
  coordination: 'Count neighbors and element shells within radius in Å. Uses the full periodic lattice for crystals. Tolerance defaults to 0.1 Å. Returns first 100 shells and full counts.',
  preview: 'Return the current rendered view as a PNG image at 1× with labels, using the scene background unless transparentBackground is true. No file is written.',
  load_example: 'Replace the current scene with a bundled example. Unsaved work may be lost. Only use when the user wants to switch structures.',
  load_structure: 'Replace the current scene with inline molecular text (up to 131072 characters). Unsaved work may be lost. Only use when requested. No paths or URLs.',
  set_orbital: 'Choose an orbital ID listed by get_state for the current demo or embedded project. Preserves surface visibility and isovalue.',
  set_frame: 'Pause a trajectory and display a one-based frame number.',
  select_atoms: 'Replace the selection with distinct atom IDs (empty clears). Mode defaults to select. Use measure with 2 or 3 atoms only if capabilities.measureMode is true. iboview_measure works independently.',
  style_atoms: 'Edit color (#RRGGBB) or relative scale for specific atom IDs. Use null to restore inheritance. Only use hidden when capabilities.hidden is true.',
  set_view: 'Change orientation, relative zoom (>1 zooms in) or rotation playback. Orientation resets pan/zoom before zoomFactor and stops spinning by default. Only use projection when capabilities.projection is true.',
  set_appearance: 'Patch display settings. Check get_state.capabilities for background (#RRGGBB or null for theme), structureVisible and cellVisible. Orbital material, opacity, surface, phase colors and isovalue require a field. See get_state for limits. Viewer preferences persist.',
};

const server = new McpServer({ name: 'iboview', version: '0.1.0' }, {
  instructions: 'Start with iboview_sessions, then iboview_get_state for the intended tab. Use its sessionId and latest revision for edits. After an error, refresh state before retrying. Only work with non-sensitive structures.',
});

for (const [method, description] of Object.entries(descriptions)) {
  const schema = commands[method];
  const inputSchema = schema ? schema.extend({ sessionId: z.uuid() }) : z.strictObject({});
  const readOnlyHint = !schema?.shape.expectedRevision;
  const destructiveHint = method === 'load_example' || method === 'load_structure';
  server.registerTool('iboview_' + method, {
    description, inputSchema, annotations: { readOnlyHint, destructiveHint, openWorldHint: false },
  }, async ({ sessionId, ...params }) => {
    const result = await requestViewer(port, { method, sessionId, params });
    const { png, ...metadata } = result;
    if (sessionId) metadata.sessionId = sessionId;
    const content = [{ type: 'text', text: JSON.stringify(metadata) }];
    if (method === 'preview') {
      if (typeof png !== 'string' || !png.startsWith('iVBORw0KGgo')) throw new Error('Invalid PNG preview.');
      content.push({ type: 'image', data: png, mimeType: 'image/png' });
    }
    return { content, structuredContent: metadata };
  });
}

await server.connect(new StdioServerTransport());
