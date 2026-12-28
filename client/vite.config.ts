import { defineConfig } from 'vitest/config'
import { baseConfig } from './test/vitest.base'

export default defineConfig({
  root: './',
  publicDir: 'public',
  // A missing file is a 404, not index.html: the untracked generated assets (baked textures,
  // steam-cache) would otherwise arrive as corrupt images and corrupt gzip
  appType: 'mpa',
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        main: './index.html'
      }
    }
  },
  server: {
    port: 5173,
    strictPort: true, // Fail if port is occupied instead of auto-incrementing
    open: false,
    host: true,
    // Allow Docker containers to reach the dev server via host.docker.internal
    allowedHosts: ['host.docker.internal']
  },
  preview: {
    port: 3001,
    open: true
  },
  // What a bare `yarn vitest run <file>` uses
  test: baseConfig.test,
})
