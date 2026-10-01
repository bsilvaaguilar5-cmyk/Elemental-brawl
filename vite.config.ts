import { defineConfig } from 'vite';

// base './' so the built index.html works when loaded from file:// inside Electron.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
    chunkSizeWarningLimit: 8000,
    assetsInlineLimit: 0,
  },
  server: { port: 5173 },
});
