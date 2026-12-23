import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import { oscalValidatorsPlugin } from './tools/oscalValidators.mjs';
import { releaseFilePlugin } from './tools/releaseFile.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as {
  version: string;
};

/** The prototype of ADR-0092 talks to programs on this computer. In development only: what is released may not. */
const automationPrototypePlugin = (): Plugin => ({
  name: 'talos-automation-prototype',
  apply: 'serve',
  transformIndexHtml: (html) => html.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:* http://localhost:*"),
});

// TALOS builds to static assets for GitHub Pages under /talos/. Decision IDs: ADR-0002.
export default defineConfig({
  base: '/talos/',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [react(), oscalValidatorsPlugin(), releaseFilePlugin(pkg.version), automationPrototypePlugin()],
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
