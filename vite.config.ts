import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { oscalValidatorsPlugin } from './tools/oscalValidators.mjs';
import { releaseFilePlugin } from './tools/releaseFile.mjs';
import { bundleCompanion, companionFilePlugin } from './tools/companionFile.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

const companion = bundleCompanion();

// TALOS builds to static assets for GitHub Pages under /talos/. Decision IDs: ADR-0002.
export default defineConfig({
  base: '/talos/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __COMPANION_VERSION__: JSON.stringify(companion.version),
    __COMPANION_SHA256__: JSON.stringify(companion.sha256),
  },
  plugins: [react(), oscalValidatorsPlugin(), releaseFilePlugin(pkg.version), companionFilePlugin(companion)],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // The generated OSCAL validators (virtual modules, ADR-0040) import this CommonJS module; the dev
  // server's dependency scan cannot see into virtual modules, so pre-bundle it explicitly.
  optimizeDeps: {
    include: ['ajv-formats/dist/formats.js'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
});
