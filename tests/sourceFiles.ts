/** All TypeScript files below a folder, for tests that read the source. */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

export const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.d.ts'))
    .map((f) => join(dir, f).replaceAll('\\', '/'));
