/**
 * Toolchain contract (ADR-0049): the audited majors of vite / vitest / @vitejs/plugin-react /
 * react-router-dom are declared and locked, `engines.node` matches Vite 8's minimum, and Dependabot
 * proposes weekly updates for npm and GitHub Actions. Decision IDs: ADR-0049, ADR-0048, ADR-0001.
 * Covers TEST-DEPS-01.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..', '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as {
  engines: { node: string };
  dependencies: Record<string, string>;
  devDependencies: Record<string, string>;
};
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')) as {
  packages: Record<string, { version: string }>;
};

const major = (v: string) => Number(/(\d+)/.exec(v)?.[1]);

const MAJORS: [string, number, 'dependencies' | 'devDependencies'][] = [
  ['vite', 8, 'devDependencies'],
  ['vitest', 5, 'devDependencies'],
  ['@vitejs/plugin-react', 6, 'devDependencies'],
  ['react-router-dom', 7, 'dependencies'],
  ['typescript', 6, 'devDependencies'],
];

describe('toolchain versions', () => {
  it.each(MAJORS)('%s is declared and locked at major %i', (name, want, section) => {
    expect(major(pkg[section][name]!)).toBe(want);
    expect(major(lock.packages[`node_modules/${name}`]!.version)).toBe(want);
  });

  it('react-router-dom is at least 7.18.7 (all known advisories fixed)', () => {
    const [ma, mi, pa] = lock.packages['node_modules/react-router-dom']!.version.split('.').map(Number);
    expect(ma! * 1e6 + mi! * 1e3 + pa!).toBeGreaterThanOrEqual(7_018_007);
  });

  it('engines.node matches the Vite 8 minimum', () => {
    expect(pkg.engines.node).toBe('>=20.19');
  });
});

describe('Dependabot', () => {
  const cfg = readFileSync(join(root, '.github', 'dependabot.yml'), 'utf8');

  it('updates npm and GitHub Actions weekly', () => {
    expect(cfg).toMatch(/^version: 2$/m);
    for (const eco of ['npm', 'github-actions']) {
      expect(cfg).toMatch(new RegExp(`- package-ecosystem: ${eco}\\n {4}directory: /\\n {4}schedule:\\n {6}interval: weekly`));
    }
  });

  it('does not propose a TypeScript that typescript-eslint cannot be installed with', () => {
    const peer = (lock.packages['node_modules/typescript-eslint'] as { peerDependencies?: Record<string, string> })
      .peerDependencies!.typescript!;
    const limit = /<(\d+\.\d+)/.exec(peer)![1];
    // When typescript-eslint supports more, this fails: raise or drop the ignore entry.
    expect(pkg.devDependencies.typescript).toMatch(/^~/); // "^" would let the next minor in, past that limit
    expect(cfg).toContain(`- dependency-name: typescript\n        versions: ['>=${limit}']`);
  });

  it('groups updates so one PR carries a week of changes', () => {
    expect(cfg).toContain('groups:');
  });
});
