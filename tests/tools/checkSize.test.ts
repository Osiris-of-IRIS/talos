/**
 * Size budget of the first load (ADR-0074 §1): the entry script, what it loads statically and the larger
 * language file, gzipped, plus a limit per image. CI fails if one is exceeded.
 * Decision IDs: ADR-0001, ADR-0074. Covers TEST-SIZE-03.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LIMITS, measureBuild } from '../../tools/check-size.mjs';

let dist: string;
beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'talos-size-'));
  mkdirSync(join(dist, 'assets'));
});
afterEach(() => rmSync(dist, { recursive: true, force: true }));

/** Random bytes do not compress: the gzipped size is the size. */
const file = (name: string, kb: number) => writeFileSync(join(dist, 'assets', name), randomBytes(kb * 1000));
function build({ entry = 100, preload = 20, de = 20, en = 10, lazy = 900, image = 100 } = {}) {
  writeFileSync(
    join(dist, 'index.html'),
    '<script type="module" crossorigin src="/talos/assets/index-a.js"></script><link rel="modulepreload" crossorigin href="/talos/assets/shared-b.js"><link rel="stylesheet" href="/talos/assets/index-c.css">',
  );
  file('index-a.js', entry);
  file('shared-b.js', preload);
  file('de-d.js', de);
  file('en-e.js', en);
  file('DashboardPage-f.js', lazy);
  file('hero-g.webp', image);
}

it('the limits the product owner set', () => expect(LIMITS).toEqual({ shellKb: 250, imageKb: 400 }));

describe('measureBuild', () => {
  it('adds entry, preloads and the larger language; pages loaded on demand do not count', () => {
    build();
    const { shellKb, problems } = measureBuild(dist);
    expect(shellKb).toBeGreaterThan(139);
    expect(shellKb).toBeLessThan(142);
    expect(problems).toEqual([]);
  });

  it('reports a shell and an image over the limit', () => {
    build({ entry: 215, image: 401 });
    expect(measureBuild(dist).problems).toEqual([
      expect.stringMatching(/^App shell: 25\d\.\d KB gzip, limit 250 KB/),
      expect.stringMatching(/^hero-g\.webp: 401\.0 KB, limit 400 KB/),
    ]);
  });

  it('fails if it cannot find what it measures, instead of passing', () => {
    build();
    rmSync(join(dist, 'assets', 'en-e.js'));
    expect(measureBuild(dist).problems).toEqual([expect.stringContaining('en')]);
    writeFileSync(join(dist, 'index.html'), '<p>nothing</p>');
    expect(() => measureBuild(dist)).toThrow(/entry script/);
  });
});
