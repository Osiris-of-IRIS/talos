/**
 * The latest finding per control, shared by the POA&M (ADR-0059 §1) and the dashboard (ADR-0060 §1):
 * by the observation's date, else the result's start; on the same instant the later one counts, but
 * within one result a failure is never hidden by a pass.
 * Decision IDs: ADR-0001, ADR-0059, ADR-0060.
 * Covers TEST-POAM-04.
 */
import { describe, expect, it } from 'vitest';
import { latestFindings } from '@/data/latestFindings';
import { createPoam } from '@/data/poamGeneration';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentResults } from '@/models/assessmentResults';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';

type State = 'satisfied' | 'not-satisfied';
let n = 0;
const id = () => `cccccccc-0000-4000-8000-${String(++n).padStart(12, '0')}`;

/** One audit: its start and `[control, state, collected?]` per finding. */
function audit(start: string, ...rows: [string, State, string?][]) {
  const items = rows.map(([control, state, collected]) => {
    const observation = { uuid: id(), description: `${control} ${start}`, methods: ['EXAMINE'], collected: collected ?? '' };
    return {
      observation: collected ? observation : undefined,
      finding: {
        uuid: id(),
        title: control,
        description: `${control} ${start}`,
        props: withTalosProp(undefined, TALOS_PROP.assessedControl, control),
        target: { type: 'objective-id', targetId: `${control}_obj`, status: { state } },
        ...(collected ? { relatedObservations: [{ observationUuid: observation.uuid }] } : {}),
      },
    };
  });
  return {
    uuid: id(),
    title: start,
    description: '',
    start,
    findings: items.map((i) => i.finding),
    observations: items.flatMap((i) => (i.observation ? [i.observation] : [])),
  };
}
const document = (...results: ReturnType<typeof audit>[]) =>
  ({ uuid: id(), metadata: { title: 'R', version: '1', oscalVersion: '1.2.3' }, importAp: { href: '#p' }, results }) as unknown as AssessmentResults;
const states = (...docs: AssessmentResults[]) =>
  Object.fromEntries([...latestFindings(docs).values()].map((f) => [f.controlId, f.finding.target.status.state]));

const JAN = '2026-01-10T00:00:00Z';
const JUN = '2026-06-10T00:00:00Z';

describe('latestFindings', () => {
  it('takes the newest per control, whatever the order of the results', () => {
    const jan = audit(JAN, ['AC-1', 'not-satisfied'], ['AC-2', 'not-satisfied']);
    const jun = audit(JUN, ['AC-1', 'satisfied']);
    expect(states(document(jan, jun))).toEqual({ 'AC-1': 'satisfied', 'AC-2': 'not-satisfied' });
    expect(states(document(jun, jan))).toEqual({ 'AC-1': 'satisfied', 'AC-2': 'not-satisfied' });
    expect(states(document(jun), document(jan))).toEqual({ 'AC-1': 'satisfied', 'AC-2': 'not-satisfied' });
  });

  it('the date of the observation wins over the start of the result', () => {
    const late = audit(JAN, ['AC-1', 'satisfied', '2026-07-01T00:00:00Z']);
    expect(states(document(audit(JUN, ['AC-1', 'not-satisfied']), late))).toEqual({ 'AC-1': 'satisfied' });
  });

  it('compares instants across time zones', () => {
    const earlier = audit('2026-06-10T01:00:00+05:00', ['AC-1', 'not-satisfied']); // 9 June, 20:00 UTC
    expect(states(document(audit('2026-06-09T22:00:00Z', ['AC-1', 'satisfied']), earlier))).toEqual({ 'AC-1': 'satisfied' });
  });

  it('same instant: the later audit counts, but within one audit a failure stays visible', () => {
    expect(states(document(audit(JAN, ['AC-1', 'not-satisfied']), audit(JAN, ['AC-1', 'satisfied'])))).toEqual({ 'AC-1': 'satisfied' });
    expect(states(document(audit(JAN, ['AC-1', 'not-satisfied'], ['AC-1', 'satisfied'])))).toEqual({ 'AC-1': 'not-satisfied' });
  });
});

describe('a date that cannot be true (ADR-0060 §3)', () => {
  const saved = (lastModified: string, ...results: ReturnType<typeof audit>[]) => {
    const doc = document(...results);
    doc.metadata.lastModified = lastModified;
    return doc;
  };
  it('no finding is newer than its document: a pass dated 2030 does not outrank a later failure', () => {
    const future = saved('2026-06-01T09:00:00Z', audit(JAN, ['AC-1', 'satisfied', '2030-01-01T00:00:00Z']));
    const real = saved('2026-06-10T09:00:00Z', audit(JUN, ['AC-1', 'not-satisfied', JUN]));
    expect(states(future, real)).toEqual({ 'AC-1': 'not-satisfied' });
    expect(states(real, future)).toEqual({ 'AC-1': 'not-satisfied' });
  });
  it('it counts from the day the document was saved', () => {
    const [found] = latestFindings([saved('2026-06-01T09:00:00Z', audit(JAN, ['AC-1', 'satisfied', '2030-01-01T00:00:00Z']))]).values();
    expect(found!.date).toBe('2026-06-01T00:00:00Z');
  });
  it('the calendar day of another time zone is no future', () => {
    const [found] = latestFindings([saved('2026-06-01T18:00:00Z', audit(JAN, ['AC-1', 'satisfied', '2026-06-02T00:00:00Z']))]).values();
    expect(found!.date).toBe('2026-06-02T00:00:00Z');
  });
});

describe('POA&M from results with several audits', () => {
  const items = (...results: ReturnType<typeof audit>[]) => {
    const artifact = document(...results);
    const record: StoredArtifact<AssessmentResults> = { uuid: artifact.uuid, type: 'assessmentResults', origin: 'user', createdAt: '', updatedAt: '', artifact };
    return createPoam({ results: record, title: 'P', factsOf: () => undefined });
  };

  it('a failure a later audit passed is no item', () => {
    expect(items(audit(JAN, ['AC-1', 'not-satisfied']), audit(JUN, ['AC-1', 'satisfied'])).empty).toBe(true);
  });

  it('a control that failed twice is one item, with the newest finding', () => {
    const { poam } = items(audit(JAN, ['AC-1', 'not-satisfied', JAN]), audit(JUN, ['AC-1', 'not-satisfied', JUN]));
    expect(poam.poamItems.map((i) => i.description)).toEqual([`AC-1 ${JUN}`]);
    expect(poam.findings).toHaveLength(1);
    expect(poam.observations).toHaveLength(1);
    expect(poam.risks).toHaveLength(1);
  });
});
