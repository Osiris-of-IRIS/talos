/**
 * Checks the size budget of a build (ADR-0074 §1): `npm run build && npm run check:size`.
 * App shell = the entry script + everything it loads statically + the larger language file, gzipped.
 * Pages loaded on demand are free. Every image has its own limit. Exits 1 if a limit is exceeded or if
 * something to measure is missing. KB = 1000 bytes, as Vite reports. Decision IDs: ADR-0074.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

export const LIMITS = { shellKb: 250, imageKb: 400 };
const LANGUAGES = ['de', 'en'];

export function measureBuild(dist) {
  const assets = join(dist, 'assets');
  const gzipKb = (name) => gzipSync(readFileSync(join(assets, name))).length / 1000;
  const html = readFileSync(join(dist, 'index.html'), 'utf8');
  const scripts = [...html.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => basename(m[1]));
  if (scripts.length === 0) throw new Error(`No entry script in ${dist}/index.html — run "npm run build" first.`);

  const problems = [];
  const files = readdirSync(assets);
  const languages = LANGUAGES.flatMap((language) => {
    const file = files.find((f) => new RegExp(`^${language}-[\\w-]+\\.js$`).test(f));
    if (!file) problems.push(`No separate text file for "${language}": are the texts back in the app shell?`);
    return file ? [gzipKb(file)] : [];
  });
  const shellKb = scripts.reduce((sum, s) => sum + gzipKb(s), 0) + Math.max(0, ...languages);
  if (shellKb > LIMITS.shellKb) {
    problems.push(`App shell: ${shellKb.toFixed(1)} KB gzip, limit ${LIMITS.shellKb} KB. Load what the first page does not need on demand.`);
  }
  for (const image of files.filter((f) => /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(f))) {
    const kb = statSync(join(assets, image)).size / 1000;
    if (kb > LIMITS.imageKb) problems.push(`${image}: ${kb.toFixed(1)} KB, limit ${LIMITS.imageKb} KB. Keep the original in resources/ and ship a WebP.`);
  }
  return { shellKb, problems };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { shellKb, problems } = measureBuild(process.argv[2] ?? 'dist');
  console.log(`App shell: ${shellKb.toFixed(1)} KB gzip of ${LIMITS.shellKb} KB`);
  for (const problem of problems) console.error(`✗ ${problem}`);
  process.exitCode = problems.length > 0 ? 1 : 0;
}
