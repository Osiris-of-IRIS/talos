/**
 * Who assessed controls they implement themselves (ADR-0058 §2b): BSI asks for separate roles (PERS.2.3.3, "SOLLTE"), so TALOS names it
 * and forbids nothing. Compared by uuid, else by name, as documents from elsewhere give a person another uuid. A role nobody was named
 * for belongs to everybody who has it (ADR-0100 §1). O(assessed controls × their roles). Pure. Decision IDs: ADR-0058, ADR-0099, ADR-0100.
 */
import type { AssessmentResults } from '@/models/assessmentResults';
import type { Party } from '@/models/oscalBase';
import { personToParty, type Directory } from '@/models/people';
import { peopleOf, type Responsible } from '@/models/responsible';
import { ASSESSOR } from '@/models/roles';
import type { SystemSecurityPlan } from '@/models/ssp';
import { resultRowsOf } from './assessmentResultsGeneration';
import { normalizeControlIdKey } from './catalogResolution';

export interface AssessorConflict {
  name: string;
  controlIds: string[];
}

const same = (a: Party, b: Party) => a.uuid === b.uuid || (!!a.name && a.name.trim().toLowerCase() === b.name?.trim().toLowerCase());

export function assessorConflicts(results: AssessmentResults, ssp: SystemSecurityPlan, directory: Directory): AssessorConflict[] {
  const { metadata } = results;
  const assessors = (metadata.responsibleParties ?? []).filter((r) => r.roleId === ASSESSOR).flatMap((r) => peopleOf({ metadata, list: [r] }, r));
  if (assessors.length === 0) return [];
  const holders = (list: readonly Responsible[] | undefined): Party[] =>
    (list ?? []).flatMap((entry) => {
      const named = peopleOf({ metadata: ssp.metadata, list }, entry);
      return named.length > 0 ? named : directory.people.filter((p) => p.roleIds.includes(entry.roleId)).map(personToParty);
    });
  const components = new Map(ssp.systemImplementation.components.map((c) => [c.uuid, holders(c.responsibleRoles)]));
  const implementers = new Map(
    ssp.controlImplementation.implementedRequirements.map((r) => [
      normalizeControlIdKey(r.controlId),
      [...holders(r.responsibleRoles), ...(r.byComponents ?? []).flatMap((b) => [...holders(b.responsibleRoles), ...(components.get(b.componentUuid) ?? [])])],
    ]),
  );
  const assessed = resultRowsOf(results).filter((r) => r.state !== 'not-assessed').map((r) => r.controlId);
  return assessors.flatMap((assessor) => {
    const controlIds = assessed.filter((id) => implementers.get(normalizeControlIdKey(id))?.some((p) => same(p, assessor)));
    return controlIds.length > 0 ? [{ name: assessor.name ?? assessor.uuid, controlIds }] : [];
  });
}
