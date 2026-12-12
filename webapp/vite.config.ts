import { defineConfig } from 'vite';
import { interactiveViewerPlugin } from './build/interactive-viewer-plugin.ts';
import { iboviewBridgePlugin } from './mcp/bridge.mjs';

export default defineConfig({
  base: './',
  plugins: [interactiveViewerPlugin(), iboviewBridgePlugin()],
  server: { strictPort: true },
});
