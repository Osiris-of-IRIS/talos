/**
 * What the audits and the SSP ask of the actions (ADR-0101 §1–§3): close after a passed audit, reopen after a failed one instead of a
 * second item, add what is new, and take over known gaps. Only the latest finding counts; what somebody decided later than an audit
 * stands. Decision IDs: ADR-0001, ADR-0101, ADR-0059, ADR-0060, ADR-0098. Covers TEST-ACT-02.
 */
import { describe, expect, it } from 'vitest';
import { acceptRisk, closeItem } from '@/data/poamDecisions';
import { actionChanges, knownGaps, withActionChange, withGaps, type ActionChange } from '@/data/poamUpkeep';
import { poamRowsOf } from '@/data/poamRows';
import type { StoredArtifact } from '@/data/db';
import type { SspRequirements } from '@/data/sspRequirements';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import { audit, poamFrom } from './actionFixtures';

type Poam = StoredArtifact<PlanOfActionAndMilestones>;
const short = (changes: ActionChange[]) => changes.map((c) => `${c.kind} ${c.controlId}`);
const changes = (poams: Poam[], results: StoredArtifact<AssessmentResults>[]) => actionChanges({ poams, results });
const applied = (poam: Poam, list: ActionChange[]): Poam => ({ ...poam, artifact: list.reduce((p, c) => withActionChange(p, c), poam.artifact) });
const states = (poam: Poam) => poamRowsOf(poam.artifact, () => undefined, '2027-12-31').map((r) => `${r.controlId} ${r.state}`).sort();

describe('Changes after an audit (TEST-ACT-02)', () => {
  const first = audit('2027-01-15', { A: 'not-satisfied', B: 'not-satisfied', C: 'satisfied' });

  it('proposes nothing for a POA&M that says what the audit says', () => {
    expect(changes([poamFrom(first)], [first])).toEqual([]);
  });

  it('closes, adds and leaves alone; afterwards there is nothing left to do', () => {
    const second = audit('2027-06-15', { A: 'satisfied', B: 'not-satisfied', C: 'not-satisfied' });
    const poam = poamFrom(first);
    const list = changes([poam], [first, second]);
    expect(short(list)).toEqual(['close A', 'add C']);
    const next = applied(poam, list);
    expect(states(next)).toEqual(['A closed', 'B open', 'C open']);
    const risk = next.artifact.risks!.find((r) => r.title === 'A title')!;
    expect(risk.riskLog!.entries[0]).toMatchObject({ statusChange: 'closed', start: '2027-06-15T00:00:00Z', description: 'A seen on 2027-06-15' });
    expect(changes([next], [first, second])).toEqual([]);
  });

  it('reopens a closed action instead of adding a second one, without its old due date', () => {
    const passed = audit('2027-06-15', { A: 'satisfied' });
    const failed = audit('2027-09-15', { A: 'not-satisfied' });
    let poam = poamFrom(first);
    poam = applied(poam, changes([poam], [first, passed]));
    const list = changes([poam], [first, passed, failed]);
    expect(short(list)).toEqual(['reopen A']);
    const next = applied(poam, list);
    expect(next.artifact.poamItems).toHaveLength(2);
    expect(states(next)).toEqual(['A open', 'B open']);
    expect(next.artifact.risks![0]).not.toHaveProperty('deadline');
    expect(changes([next], [first, passed, failed])).toEqual([]);
  });

  it('believes proof given by hand until a later audit fails', () => {
    const poam = poamFrom(first);
    poam.artifact = closeItem(poam.artifact, 'A', { proof: 'done', href: '', day: '2027-03-01' });
    expect(changes([poam], [first])).toEqual([]);
    expect(changes([poam], [first, audit('2027-02-15', { A: 'not-satisfied' })])).toEqual([]);
    expect(short(changes([poam], [first, audit('2027-03-02', { A: 'not-satisfied' })]))).toEqual(['reopen A']);
  });

  it('does not reopen what was closed by hand on the day of the audit it already knows', () => {
    const poam = poamFrom(first);
    poam.artifact = closeItem(poam.artifact, 'A', { proof: 'done', href: '', day: '2027-01-15' });
    expect(changes([poam], [first])).toEqual([]);
  });

  it('does not reopen a closed action while another one for the control is open', () => {
    const second = audit('2027-02-15', { A: 'not-satisfied' });
    const [older, newer] = [poamFrom(first), poamFrom(second)];
    older.artifact = closeItem(older.artifact, 'A', { proof: 'done', href: '', day: '2027-02-01' });
    expect(changes([older, newer], [first, second, audit('2027-03-15', { A: 'not-satisfied' })])).toEqual([]);
  });

  it('sees a finding that was corrected in the same document', () => {
    const corrected = structuredClone(first);
    corrected.artifact.results[0]!.findings![0]!.target.status.state = 'satisfied';
    expect(short(changes([poamFrom(first)], [corrected]))).toEqual(['close A']);
  });

  it('leaves an accepted risk alone while the audits fail, and closes it when one passes', () => {
    const poam = poamFrom(first);
    poam.artifact = acceptRisk(poam.artifact, 'A', { by: { uuid: 'eeeeeeee-0000-4000-8000-000000000001', type: 'person', name: 'E' }, reason: 'r', until: '2028-01-01', day: '2027-02-01' });
    expect(changes([poam], [first, audit('2027-06-15', { A: 'not-satisfied' })])).toEqual([]);
    expect(short(changes([poam], [first, audit('2027-06-15', { A: 'satisfied' })]))).toEqual(['close A']);
  });

  const ID = 'abcdefab-0000-4000-8000-000000000001';
  it('knows an action in any POA&M of the system, whatever way its id is written', () => {
    const upper = audit('2027-02-15', { [`_${ID.toUpperCase()}`]: 'not-satisfied' });
    const lower = audit('2027-03-15', { [`_${ID}`]: 'not-satisfied' });
    expect(changes([poamFrom(upper), poamFrom(audit('2027-01-01', { Z: 'not-satisfied' }))], [upper, lower]).filter((c) => c.controlId.includes(ID))).toEqual([]);
  });

  it('compares 1,000 controls over three audits in less than a second', () => {
    const all = (state: 'satisfied' | 'not-satisfied') => Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [`C${i}`, state]));
    const audits = [audit('2027-01-01', all('not-satisfied')), audit('2027-02-01', all('not-satisfied')), audit('2027-03-01', all('satisfied'))];
    const poam = poamFrom(audits[0]!);
    const start = performance.now();
    expect(changes([poam], audits)).toHaveLength(1000);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('closes the same action in two POA&Ms made before there was one per system', () => {
    const second = audit('2027-02-15', { A: 'not-satisfied' });
    const passed = audit('2027-06-15', { A: 'satisfied' });
    const poams = [poamFrom(first), poamFrom(second)];
    const list = changes(poams, [first, second, passed]);
    expect(short(list)).toEqual(['close A', 'close A']);
    expect(list.map((c) => c.item?.poam)).toEqual(poams.map((p) => p.uuid));
  });
});

describe('Known gaps without an audit (TEST-ACT-02)', () => {
  const requirement = (controlId: string, state?: string) => ({
    uuid: controlId, controlId, ...(state ? { byComponents: [{ uuid: 'b', componentUuid: 'c', description: `How ${controlId}`, implementationStatus: { state } }] } : {}),
  });
  const control = (id: string) => ({ id, title: `Title ${id}` });
  const ssp = { controlImplementation: { implementedRequirements: [requirement('P', 'planned'), requirement('Q', 'partial'), requirement('I', 'implemented'), requirement('U'), requirement('X', 'planned'), requirement('W', 'planned')] } } as unknown as SystemSecurityPlan;
  const requirements = {
    resolve: (id: string) => ({ state: 'required', control: control(id) }),
    isRequired: (id: string) => id !== 'W',
    isAdditional: (id: string) => id === 'X',
    statusOf: (r: { byComponents?: { implementationStatus: { state: string } }[] }) => r.byComponents?.[0]?.implementationStatus.state ?? 'unspecified',
    missing: [control('M')],
    missingCounted: [control('M')],
  } as unknown as SspRequirements;

  it('offers what is planned, partial or missing, and apart from it what nobody has answered', () => {
    const gaps = knownGaps(ssp, requirements, { poams: [], changes: [] });
    expect(gaps.map((g) => `${g.controlId} ${g.status} ${g.suggested}`)).toEqual(['P planned true', 'Q partial true', 'U unspecified false', 'M missing true']);
  });

  it('leaves out what has an action, or gets one from an audit', () => {
    const failed = audit('2027-01-15', { P: 'not-satisfied' });
    const poams = [poamFrom(failed)];
    expect(knownGaps(ssp, requirements, { poams, changes: [] }).map((g) => g.controlId)).toEqual(['Q', 'U', 'M']);
    expect(knownGaps(ssp, requirements, { poams: [], changes: changes([], [failed]) }).map((g) => g.controlId)).toEqual(['Q', 'U', 'M']);
  });

  it('adds them without a finding; a passed audit on or after that day closes them, an older one does not', () => {
    const base = poamFrom(audit('2027-01-15', { Z: 'not-satisfied' }));
    const gaps = knownGaps(ssp, requirements, { poams: [base], changes: [] }).filter((g) => g.suggested);
    const poam: Poam = { ...base, artifact: withGaps(base.artifact, gaps, '2027-03-01') };
    expect(states(poam)).toEqual(['M open', 'P open', 'Q open', 'Z open']);
    expect(poam.artifact.poamItems.find((i) => i.title.includes('Title P'))).not.toHaveProperty('relatedFindings');
    expect(changes([poam], [audit('2027-02-01', { P: 'satisfied' })])).toEqual([]);
    expect(short(changes([poam], [audit('2027-03-01', { P: 'satisfied' })]))).toEqual(['close P']);
  });

  it('opens a closed action again instead of adding a second one', () => {
    const base = poamFrom(audit('2027-01-15', { P: 'not-satisfied' }));
    base.artifact = closeItem(base.artifact, 'P', { proof: 'x', href: '', day: '2027-02-01' });
    const [gap] = knownGaps(ssp, requirements, { poams: [base], changes: [] });
    expect(gap).toMatchObject({ controlId: 'P', suggested: false });
    const next = withGaps(base.artifact, [gap!], '2027-03-01');
    expect(next.poamItems).toHaveLength(1);
    expect(poamRowsOf(next, () => undefined, '2027-03-01')[0]!.state).toBe('open');
  });
});
