/**
 * SSP parameter values (ADR-0051 §6/§7): immutable set-parameter helpers for a by-component, the edit
 * state of a param (fixed by profile/catalog, one choice, several choices, free text), choice
 * problems, and the TALOS warning rule for out-of-range values (resolved through the SSP's import
 * profile and the workspace catalogs). Decision IDs: ADR-0051, ADR-0040, ADR-0050.
 * Covers TEST-SSPPARAM-01.
 */
import { describe, it, expect } from 'vitest';
import {
  withSetParameterValues,
  getSetParameterValues,
  paramEditState,
  paramChoiceProblem,
} from '@/models/sspParameters';
import { talosRuleFindings } from '@/data/talosRules';
import { createBlankSsp } from '@/features/ssps/blank';
import type { Parameter } from '@/models/control';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';

const one: Parameter = { id: 'one', select: { choice: ['monthly', 'yearly'] } };
const many: Parameter = { id: 'many', select: { howMany: 'one-or-more', choice: ['a', 'b', 'c'] } };
const free: Parameter = { id: 'free', label: 'Who' };
const fixed: Parameter = { id: 'fixed', values: ['BSI Grundschutz++'] };

describe('withSetParameterValues', () => {
  it('adds, replaces and removes entries immutably, never leaving empty arrays', () => {
    const start = Object.freeze([Object.freeze({ paramId: 'x', values: ['1'] })]);
    const added = withSetParameterValues(start, 'y', ['2']);
    expect(added).toEqual([
      { paramId: 'x', values: ['1'] },
      { paramId: 'y', values: ['2'] },
    ]);
    expect(withSetParameterValues(added, 'x', ['3'])).toEqual([
      { paramId: 'x', values: ['3'] },
      { paramId: 'y', values: ['2'] },
    ]);
    expect(withSetParameterValues(added, 'x', [])).toEqual([{ paramId: 'y', values: ['2'] }]);
    expect(withSetParameterValues([{ paramId: 'y', values: ['2'] }], 'y', [' '])).toBeUndefined();
    expect(withSetParameterValues(undefined, 'z', [])).toBeUndefined();
    expect(start).toEqual([{ paramId: 'x', values: ['1'] }]);
  });

  it('reads values', () => {
    expect(getSetParameterValues([{ paramId: 'x', values: ['1'] }], 'x')).toEqual(['1']);
    expect(getSetParameterValues(undefined, 'x')).toEqual([]);
  });
});

describe('paramEditState', () => {
  it('a param with values is fixed (set by profile or catalog)', () => {
    expect(paramEditState(fixed)).toEqual({ mode: 'fixed', values: ['BSI Grundschutz++'] });
  });

  it('choices give one / many, otherwise free text', () => {
    expect(paramEditState(one)).toEqual({ mode: 'choice-one', choices: ['monthly', 'yearly'] });
    expect(paramEditState(many)).toEqual({ mode: 'choice-many', choices: ['a', 'b', 'c'] });
    expect(paramEditState(free)).toEqual({ mode: 'text' });
  });
});

describe('paramChoiceProblem', () => {
  it('flags values outside the choices and several values for how-many one', () => {
    expect(paramChoiceProblem(one, ['monthly'])).toBeUndefined();
    expect(paramChoiceProblem(one, ['weekly'])).toBe('not-a-choice');
    expect(paramChoiceProblem(one, ['monthly', 'yearly'])).toBe('too-many-values');
    expect(paramChoiceProblem(many, ['a', 'c'])).toBeUndefined();
    expect(paramChoiceProblem(many, ['a', 'z'])).toBe('not-a-choice');
    expect(paramChoiceProblem(free, ['anything'])).toBeUndefined();
  });
});

describe('TALOS rule: param values outside the choices (warning)', () => {
  const catalogUuid = '1c1c1c1c-1111-4222-8333-444455556666';
  const profileUuid = '2d2d2d2d-1111-4222-8333-444455556666';
  const catRes = '3e3e3e3e-1111-4222-8333-444455556666';
  const profRes = '4f4f4f4f-1111-4222-8333-444455556666';
  const catalog: StoredArtifact<Catalog> = {
    uuid: catalogUuid,
    type: 'catalog',
    origin: 'user',
    createdAt: '',
    updatedAt: '1',
    artifact: {
      uuid: catalogUuid,
      metadata: {
        title: 'C',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-01T00:00:00Z',
      },
      controls: [{ id: 'ac-1', title: 'Policy', params: [one, many] }],
    },
  };
  const profile: StoredArtifact<Profile> = {
    uuid: profileUuid,
    type: 'profile',
    origin: 'user',
    createdAt: '',
    updatedAt: '1',
    artifact: {
      uuid: profileUuid,
      metadata: {
        title: 'P',
        version: '1',
        oscalVersion: '1.2.3',
        lastModified: '2026-12-01T00:00:00Z',
      },
      imports: [{ href: `#${catRes}`, includeAll: {} }],
      backMatter: { resources: [{ uuid: catRes, documentIds: [{ identifier: catalogUuid }] }] },
    },
  };

  function ssp(): SystemSecurityPlan {
    const s = createBlankSsp();
    return {
      ...s,
      importProfile: { href: `#${profRes}` },
      backMatter: { resources: [{ uuid: profRes, documentIds: [{ identifier: profileUuid }] }] },
      controlImplementation: {
        ...s.controlImplementation,
        implementedRequirements: [
          {
            uuid: '5a5a5a5a-1111-4222-8333-444455556666',
            controlId: 'ac-1',
            setParameters: [{ paramId: 'one', values: ['weekly'] }],
            byComponents: [
              {
                uuid: '6b6b6b6b-1111-4222-8333-444455556666',
                componentUuid:
                  s.systemImplementation.components[0]?.uuid ??
                  '7c7c7c7c-1111-4222-8333-444455556666',
                description: 'x',
                setParameters: [
                  { paramId: 'many', values: ['a'] },
                  { paramId: 'one', values: ['monthly', 'yearly'] },
                ],
              },
            ],
          },
        ],
      },
    };
  }

  it('reports requirement and by-component values as warnings with pointers', () => {
    const findings = talosRuleFindings('systemSecurityPlan', ssp(), {
      profiles: [profile],
      catalogs: [catalog],
    }).filter((f) => f.code.startsWith('param-'));
    const base = '/system-security-plan/control-implementation/implemented-requirements/0';
    expect(findings).toEqual([
      {
        pointer: `${base}/set-parameters/0/values`,
        code: 'param-value-not-a-choice',
        params: { paramId: 'one', controlId: 'ac-1' },
        severity: 'warning',
      },
      {
        pointer: `${base}/by-components/0/set-parameters/1/values`,
        code: 'param-too-many-values',
        params: { paramId: 'one', controlId: 'ac-1' },
        severity: 'warning',
      },
    ]);
  });

  it('is silent when the import profile or its catalogs are not in the workspace', () => {
    expect(
      talosRuleFindings('systemSecurityPlan', ssp(), { profiles: [profile] }).filter((f) =>
        f.code.startsWith('param-'),
      ),
    ).toEqual([]);
  });
});
