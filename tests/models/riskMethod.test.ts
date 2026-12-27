/**
 * The method for risks of the institution (ADR-0114; BSI 300-1, annex 3, 1–10): scales, matrix and texts in the SSP of the ISMS, approved by
 * the management; a later change needs a new approval, and so does a year. The same approval for protection need and order (2.10).
 * Decision IDs: ADR-0001, ADR-0114, ADR-0110. Covers TEST-REG-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetComplianceForTests, checkDocumentCompliance } from '@/data/complianceCheck';
import { createBlankSsp } from '@/features/ssps/blank';
import type { BusinessProcess } from '@/models/businessProcess';
import { buildExportDocument } from '@/models/exportDocument';
import { approvalOf, approvalState, needDigest, needSummary, withApproval } from '@/models/managementApproval';
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, RISK_LEVELS, isAbove, riskLevel } from '@/models/riskLevel';
import { METHOD_TEXTS, matrixProblems, methodDigest, methodOf, missingTexts, withMethod, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { goalsOfThreat } from '@/models/threatGoals';

const JONAS = { uuid: 'eeeeeeee-0000-4000-8000-000000000002', type: 'person' as const, name: 'Jonas Berg' };
const METHOD: RiskMethod = {
  texts: Object.fromEntries(METHOD_TEXTS.map((id) => [id, `Text\n\nabout ${id}`])) as RiskMethod['texts'],
  likelihood: Object.fromEntries(LIKELIHOODS.map((id) => [id, { name: `L ${id}`, criterion: `often as ${id}` }])) as RiskMethod['likelihood'],
  impact: Object.fromEntries(IMPACTS.map((id) => [id, { name: `I ${id}`, criterion: '' }])) as RiskMethod['impact'],
  levels: Object.fromEntries(RISK_LEVELS.map((id) => [id, `R ${id}`])) as RiskMethod['levels'],
  matrix: { ...BSI_MATRIX, negligible: ['low', 'low', 'low', 'medium'] },
  acceptable: 'medium',
};
const ssp = (): SystemSecurityPlan => {
  const s = createBlankSsp();
  s.metadata.title = 'ISMS';
  s.systemCharacteristics.props = [{ name: 'x', value: 'foreign', ns: 'https://example.org' }];
  return s;
};
const APPROVAL = { by: JONAS, day: '2027-02-01', note: 'Board', href: 'https://example.org/b' };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetComplianceForTests();
});

describe('The method (TEST-REG-01)', () => {
  it('comes back as it was written, beside what others wrote, and replaces the one before', () => {
    const once = withMethod(ssp(), { ...METHOD, acceptable: 'low' });
    const s = withMethod(once, METHOD);
    expect(methodOf(s)).toEqual(METHOD);
    expect(s.systemCharacteristics.props).toHaveLength(withMethod(ssp(), METHOD).systemCharacteristics.props!.length);
    expect(s.systemCharacteristics.props![0]).toEqual({ name: 'x', value: 'foreign', ns: 'https://example.org' });
    expect(methodOf(ssp())).toBeUndefined();
  });

  it('is not read when a grade or a row of the matrix is missing or unknown', () => {
    const s = withMethod(ssp(), METHOD);
    const without = (drop: (p: { name: string; class?: string }) => boolean) => ({ ...s, systemCharacteristics: { ...s.systemCharacteristics, props: s.systemCharacteristics.props!.filter((p) => !drop(p)) } });
    expect(methodOf(without((p) => p.class === 'rare'))).toBeUndefined();
    expect(methodOf(without((p) => p.name === 'level-matrix' && p.class === 'limited'))).toBeUndefined();
    const broken = structuredClone(s);
    broken.systemCharacteristics.props!.find((p) => p.name === 'level-matrix')!.value = 'low low low huge';
    expect(methodOf(broken)).toBeUndefined();
  });

  it('can be saved without all texts, but not without names, or with a matrix that falls', () => {
    const open = { ...METHOD, texts: { ...METHOD.texts, appetite: ' ' } };
    expect(missingTexts(open)).toEqual(['appetite']);
    expect(methodOf(withMethod(ssp(), open))!.texts.appetite).toBe('');
    expect(() => withMethod(ssp(), { ...METHOD, levels: { ...METHOD.levels, low: ' ' } })).toThrow();
    expect(matrixProblems(BSI_MATRIX)).toEqual([]);
    const falling = { ...BSI_MATRIX, limited: ['medium', 'low', 'medium', 'high'] } as RiskMethod['matrix'];
    expect(matrixProblems(falling)).toEqual(['limited']);
    expect(matrixProblems({ ...BSI_MATRIX, existential: ['low', 'low', 'low', 'low'] })).toEqual(['existential']);
    expect(() => withMethod(ssp(), { ...METHOD, matrix: falling })).toThrow();
  });

  it('decides the level, and what is above the limit', () => {
    expect(riskLevel('very-frequent', 'negligible', METHOD.matrix)).toBe('medium');
    expect(riskLevel('very-frequent', 'negligible')).toBe('low');
    expect(RISK_LEVELS.map((l) => isAbove(l, 'medium'))).toEqual([false, false, true, true]);
  });

  it('is approved in the history of the document; a change or a year asks for it again; schema-valid', async () => {
    const s = withMethod(ssp(), METHOD);
    expect(approvalState(approvalOf(s, 'risk-method'), methodDigest(METHOD), '2027-02-01')).toBe('missing');
    const approved = withApproval(s, 'risk-method', { ...APPROVAL, digest: methodDigest(METHOD) });
    const found = approvalOf(approved, 'risk-method');
    expect(found).toMatchObject({ by: 'Jonas Berg', day: '2027-02-01', href: 'https://example.org/b', note: 'Board' });
    expect(approvalOf(approved, 'protection-need')).toBeUndefined();
    const state = (method: RiskMethod, day: string) => approvalState(found, methodDigest(method), day);
    expect(state(methodOf(approved)!, '2028-01-31')).toBe('valid');
    expect(state(METHOD, '2028-02-01')).toBe('review');
    expect(state({ ...METHOD, acceptable: 'high' }, '2027-02-02')).toBe('changed');
    expect(state({ ...METHOD, matrix: BSI_MATRIX }, '2027-02-02')).toBe('changed');
    const again = withApproval(approved, 'risk-method', { ...APPROVAL, day: '2028-02-01', digest: methodDigest(METHOD) });
    expect(again.metadata.actions).toHaveLength(2);
    expect(approvalOf(again, 'risk-method')!.day).toBe('2028-02-01');
    expect(again.metadata.parties!.filter((p) => p.name === 'Jonas Berg')).toHaveLength(1);
    expect((await checkDocumentCompliance('systemSecurityPlan', buildExportDocument('systemSecurityPlan', { ...again, importProfile: { href: 'https://example.org/p.json' } }))).issues.filter((i) => /actions|props/.test(JSON.stringify(i)))).toEqual([]);
  });

  it('refuses an approval without a person', () => {
    expect(() => withApproval(ssp(), 'risk-method', { ...APPROVAL, by: { ...JONAS, name: ' ' }, digest: 'x' })).toThrow();
  });
});

describe('Protection need and order (TEST-REG-01)', () => {
  const process = (id: string, over: Partial<BusinessProcess> = {}): BusinessProcess => ({ uuid: id, id, name: `Process ${id}`, responsible: '', purpose: '', assets: [], informationTypes: [], needs: { confidentiality: { need: 'high', reason: 'Law' } }, ...over });
  it('an approval holds for need and order, whatever the sorting; not for a name or a reason', () => {
    const base = [process('P1', { order: 1 }), process('P2')];
    const digest = needDigest(base);
    expect(needDigest([...base].reverse())).toBe(digest);
    expect(needDigest([process('P1', { order: 1, name: 'New', needs: { confidentiality: { need: 'high', reason: 'Other' } } }), base[1]!])).toBe(digest);
    expect(needDigest([process('P1', { order: 2 }), base[1]!])).not.toBe(digest);
    expect(needDigest([process('P1', { order: 1, needs: { confidentiality: { need: 'normal', reason: '' } } }), base[1]!])).not.toBe(digest);
    expect(needDigest([base[0]!])).not.toBe(digest);
    expect(needSummary(base)).toContain('P1 Process P1');
  });
});

describe('Threats and goals (TEST-REG-01)', () => {
  it('as BSI 200-3 says, table 1; all three for one it does not know', () => {
    expect(goalsOfThreat('G 0.1')).toEqual(['availability']);
    expect(goalsOfThreat('G 0.16')).toEqual(['confidentiality', 'availability']);
    expect(goalsOfThreat('G 0.22')).toEqual(['integrity']);
    expect(goalsOfThreat('G 0.30')).toHaveLength(3);
    expect(goalsOfThreat('G 9.99')).toHaveLength(3);
    const all = Array.from({ length: 47 }, (_, i) => goalsOfThreat(`G 0.${i + 1}`).length);
    expect(all.reduce((a, b) => a + b)).toBe(93);
  });
});
