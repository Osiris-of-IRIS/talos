/**
 * TALOS-namespaced props (ADR-0044, PO decisions 2026-11-16 / 2026-11-18): every prop TALOS itself
 * defines carries `ns` = the TALOS namespace URI, readers only accept props in that namespace, and
 * no source file writes a TALOS prop name outside the one helper module.
 * Decision IDs: ADR-0044. Covers TEST-NS-01.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
  TALOS_NS,
  TALOS_PROP,
  getTalosProp,
  isTalosProp,
  withTalosProp,
  withoutTalosProp,
} from '@/models/talosProps';
import type { Prop } from '@/models/oscalBase';

describe('TALOS namespace', () => {
  it('is the PO-approved URI', () => {
    expect(TALOS_NS).toBe('https://osiris-of-iris.github.io/talos/ns');
  });

  it('lists exactly the TALOS props, with their unchanged names (PO Q1, 2026-12-07; ADR-0057, ADR-0064, ADR-0087, ADR-0108, ADR-0114)', () => {
    expect(Object.values(TALOS_PROP).sort()).toEqual(
      ['bootstrap-source', 'bootstrap-groups', 'bootstrap-value', 'bootstrap-roles', 'groups', 'source-component-definition-uuid', 'source-component-uuid', 'source-snapshot', 'generated-by', 'objective-source', 'assessed-control', 'non-fulfilment', 'management-decision', 'category-not-applicable', 'category-decided-on', 'resolved-record',
        'plan-authorized', 'risk-number', 'risk-subject', 'protection-goal', 'measures-in-place', 'risk-method-text', 'likelihood-grade', 'impact-grade', 'level-grade', 'level-matrix', 'risk-acceptable-level', 'approved-content', 'subject-need'].sort(),
    );
  });
});

describe('withTalosProp', () => {
  it('adds the prop with the TALOS ns', () => {
    expect(withTalosProp(undefined, TALOS_PROP.groups, 'g-1')).toEqual([
      { name: 'groups', value: 'g-1', ns: TALOS_NS },
    ]);
  });

  it('replaces an existing TALOS prop of that name but keeps foreign props of the same name', () => {
    const foreign: Prop = { name: 'groups', value: 'theirs' };
    const other: Prop = { name: 'groups', value: 'other-ns', ns: 'https://example.org/ns' };
    const props = withTalosProp([foreign, other, { name: 'groups', value: 'old', ns: TALOS_NS }], TALOS_PROP.groups, 'new');
    expect(props).toEqual([foreign, other, { name: 'groups', value: 'new', ns: TALOS_NS }]);
  });
});

describe('getTalosProp / isTalosProp', () => {
  it('reads the TALOS-namespaced value', () => {
    expect(getTalosProp([{ name: 'groups', value: 'g-1', ns: TALOS_NS }], TALOS_PROP.groups)).toBe('g-1');
  });

  it('ignores a same-named prop without ns (no old form, PO 2026-11-16)', () => {
    expect(getTalosProp([{ name: 'groups', value: 'g-1' }], TALOS_PROP.groups)).toBeUndefined();
  });

  it('ignores a same-named prop in another namespace', () => {
    expect(getTalosProp([{ name: 'groups', value: 'g-1', ns: 'https://example.org/ns' }], TALOS_PROP.groups)).toBeUndefined();
  });

  it('isTalosProp needs both the name and the namespace', () => {
    expect(isTalosProp({ name: 'groups', value: 'x', ns: TALOS_NS }, TALOS_PROP.groups)).toBe(true);
    expect(isTalosProp({ name: 'groups', value: 'x', ns: TALOS_NS }, TALOS_PROP.bootstrapSource)).toBe(false);
    expect(isTalosProp({ name: 'groups', value: 'x' }, TALOS_PROP.groups)).toBe(false);
  });
});

describe('withoutTalosProp', () => {
  it('removes only the TALOS prop of that name', () => {
    const foreign: Prop = { name: 'groups', value: 'theirs' };
    expect(withoutTalosProp([foreign, { name: 'groups', value: 'x', ns: TALOS_NS }], TALOS_PROP.groups)).toEqual([foreign]);
  });
});

/** Guard: TALOS prop names may only be spelled out in the helper module, so nothing writes one without `ns`. */
describe('source guard', () => {
  const srcRoot = join(__dirname, '..', '..', 'src');
  const helper = join('models', 'talosProps.ts');

  function files(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return files(full);
      return /\.(ts|tsx)$/.test(entry) ? [full] : [];
    });
  }

  it('no source file outside talosProps.ts names a TALOS prop or the old implementation-status prop', () => {
    const names = [...Object.values(TALOS_PROP), 'implementation-status'];
    const offenders: string[] = [];
    for (const file of files(srcRoot)) {
      const rel = relative(srcRoot, file);
      if (rel === helper || rel.startsWith('generated')) continue;
      // Comments may mention the names; only string literals in code count.
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
      for (const name of names) {
        if (new RegExp(`['"\`]${name}['"\`]`).test(code)) offenders.push(`${rel}: '${name}'`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
