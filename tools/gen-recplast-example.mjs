#!/usr/bin/env node
/**
 * Write src/data/examples/recplast-documents.json, the example documents shipped with the app
 * (ADR-0063 §3), from tools/recplast-example/content.ts. Offline and deterministic: the same input
 * gives the same file. Run it after changing the content or the golden BSI excerpts, then
 * `npx vitest run tests/data/exampleDocuments.test.ts`.
 */
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const OUT = 'src/data/examples/recplast-documents.json';
const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { buildExampleDocuments } = await server.ssrLoadModule('/tools/recplast-example/build.ts');
  const out = buildExampleDocuments();
  writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${OUT}: ${out.documents.length} documents`);
} finally {
  await server.close();
}
