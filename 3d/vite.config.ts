import { defineConfig } from 'vite';
import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

// index.html is the game. *-lab.html pages are developer sandboxes: served by
// `npm run dev`, never part of the production build.
const labs = readdirSync(__dirname).filter((f) => f.endsWith('-lab.html'));

export default defineConfig({
  base: './',
  // HMR is off on purpose: several people edit at once, a page must only change when it is reloaded.
  server: { hmr: false, watch: { ignored: ['**/tools/**', '**/docs/**'] } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    outDir: 'dist',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      input: { main: resolve(__dirname, 'index.html') },
      output: {
        manualChunks: (id) =>
          id.includes('@dimforge') ? 'rapier' : id.includes('node_modules/three') || id.includes('postprocessing') ? 'three' : undefined,
      },
    },
  },
  optimizeDeps: { entries: ['index.html', ...labs], include: ['three', 'three/examples/jsm/utils/BufferGeometryUtils.js', 'postprocessing', '@dimforge/rapier3d-compat'] },
});
