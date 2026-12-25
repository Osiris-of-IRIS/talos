/** Audits and POA&Ms for the tests of actions (ADR-0101): an audit is a results document with one finding per control. */
import { createPoam } from '@/data/poamGeneration';
import type { StoredArtifact } from '@/data/db';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { TALOS_PROP, withTalosProp } from '@/models/talosProps';

export type State = 'satisfied' | 'not-satisfied';
let n = 0;
export const newId = () => `dddddddd-0000-4000-8000-${String(++n).padStart(12, '0')}`;

export const stored = <T extends { uuid: string }>(type: StoredArtifact['type'], artifact: T, createdAt = `2027-01-01T00:00:${String(++n % 60).padStart(2, '0')}Z`) =>
  ({ uuid: artifact.uuid, type, origin: 'user', createdAt, updatedAt: createdAt, artifact }) as StoredArtifact<T>;

/** `madeAt`: when the document was made, which decides between audits of one day. */
export function audit(day: string, outcomes: Record<string, State>, madeAt = `${day}T12:00:00Z`): StoredArtifact<AssessmentResults> {
  const observations = Object.keys(outcomes).map((control) => ({
    uuid: newId(), description: `${control} seen on ${day}`, methods: ['EXAMINE'], collected: `${day}T00:00:00Z`, props: withTalosProp(undefined, TALOS_PROP.assessedControl, control),
  }));
  const findings = Object.entries(outcomes).map(([control, state], i) => ({
    uuid: newId(), title: `${control} title`, description: observations[i]!.description, props: withTalosProp(undefined, TALOS_PROP.assessedControl, control),
    target: { type: 'statement-id' as const, targetId: `${control}_stm`, status: { state } }, relatedObservations: [{ observationUuid: observations[i]!.uuid }],
  }));
  const uuid = newId();
  return stored('assessmentResults', {
    uuid,
    metadata: { title: `Audit ${day}`, version: '1', oscalVersion: '1.2.3', lastModified: '2030-01-01T00:00:00Z' },
    importAp: { href: '#plan' },
    results: [{ uuid: newId(), title: day, description: 'x', start: `${day}T00:00:00Z`, reviewedControls: { controlSelections: [{}] }, observations, findings }],
  } as unknown as AssessmentResults, madeAt);
}

export const poamFrom = (results: StoredArtifact<AssessmentResults>, sspUuid?: string): StoredArtifact<PlanOfActionAndMilestones> =>
  stored('planOfActionAndMilestones', createPoam({ results, title: 'Plan', factsOf: () => undefined, ...(sspUuid ? { sspUuid, sspTitle: 'System' } : {}) }).poam, results.createdAt);
