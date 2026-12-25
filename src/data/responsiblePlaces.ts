/**
 * Every place of a document where OSCAL says who is responsible, under one name (ADR-0099 §1): the editors, the overview and the
 * answers of people read and change them here and nowhere else. Pure. Decision IDs: ADR-0099, ADR-0100, ADR-0059.
 */
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Control } from '@/models/control';
import { controlStatus } from '@/models/implementationStatus';
import type { OscalArtifact, OscalArtifactType, ResponsibleParty } from '@/models/oscalBase';
import { peopleParamsOf } from '@/models/peopleParams';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { applyResponsible, withoutUnusedParties, type Responsible, type ResponsibleForm, type ResponsibleState } from '@/models/responsible';
import { ASSESSOR } from '@/models/roles';
import type { SspImplementedRequirement, SystemSecurityPlan } from '@/models/ssp';
import { withAssessors } from './assessmentResultsGeneration';
import { poamTaskOf } from './poamRows';
import { poamItemKey } from './poamState';

export const SUBJECT_KINDS = ['system', 'requirement', 'by-component', 'component', 'asset', 'task', 'poam-item', 'assessment'] as const;
export type SubjectKind = (typeof SUBJECT_KINDS)[number];
/** What somebody is responsible for. `id`: its uuid; none for the document as a whole. */
export interface ResponsibleSubject {
  kind: SubjectKind;
  id?: string;
}
export type ResponsibleChange = (state: ResponsibleState) => ResponsibleState;
export type OnResponsible = (subject: ResponsibleSubject, change: ResponsibleChange) => void;

/** An object that may have a list; `parties`: in the form that needs a party. */
interface Holder {
  responsibleRoles?: Responsible[];
  responsibleParties?: Responsible[] | ResponsibleParty[];
}
export interface Place {
  subject: ResponsibleSubject;
  form: ResponsibleForm;
  /** The object in the document that holds the list. */
  holder: Holder;
  /** Its name in the document; the id of the control for a requirement. */
  name: string;
  /** Only these roles of the list are about the subject. */
  only?: string;
}

const assetName = (item: { description: string; props?: { name: string; value: string }[] }) => item.props?.find((p) => p.name === 'asset-id')?.value ?? item.description;

export function placesOf(type: OscalArtifactType, document: OscalArtifact): Place[] {
  switch (type) {
    case 'systemSecurityPlan': {
      const ssp = document as SystemSecurityPlan;
      const { components = [], inventoryItems = [] } = ssp.systemImplementation ?? {};
      return [
        ...(ssp.systemCharacteristics ? [{ subject: { kind: 'system' as const }, form: 'parties' as const, holder: ssp.systemCharacteristics, name: ssp.systemCharacteristics.systemName }] : []),
        ...components.map((c): Place => ({ subject: { kind: 'component', id: c.uuid }, form: 'roles', holder: c, name: c.title })),
        ...inventoryItems.map((i): Place => ({ subject: { kind: 'asset', id: i.uuid }, form: 'parties', holder: i, name: assetName(i) })),
        ...(ssp.controlImplementation?.implementedRequirements ?? []).flatMap((r): Place[] => [
          { subject: { kind: 'requirement', id: r.uuid }, form: 'roles', holder: r, name: r.controlId },
          ...(r.byComponents ?? []).filter((b) => b.responsibleRoles?.length).map((b): Place => ({ subject: { kind: 'by-component', id: b.uuid }, form: 'roles', holder: b, name: r.controlId })),
        ]),
      ];
    }
    case 'componentDefinition':
      return ((document as ComponentDefinition).components ?? []).map((c) => ({ subject: { kind: 'component', id: c.uuid }, form: 'roles', holder: c, name: c.title }));
    case 'assessmentPlan':
      return ((document as AssessmentPlan).tasks ?? []).map((task) => ({ subject: { kind: 'task', id: task.uuid }, form: 'roles', holder: task, name: task.title }));
    case 'planOfActionAndMilestones': {
      const poam = document as PlanOfActionAndMilestones;
      return (poam.poamItems ?? []).flatMap((item, i) => {
        const task = poamTaskOf(poam, item);
        return task ? [{ subject: { kind: 'poam-item' as const, id: poamItemKey(item, i) }, form: 'roles' as const, holder: task, name: item.title }] : [];
      });
    }
    case 'assessmentResults':
      return [{ subject: { kind: 'assessment' }, form: 'parties', holder: document.metadata, name: document.metadata.title, only: ASSESSOR }];
    default:
      return [];
  }
}

export function listOf({ holder, form, only }: Place): Responsible[] {
  const list: Responsible[] = (form === 'parties' ? holder.responsibleParties : holder.responsibleRoles) ?? [];
  return only ? list.filter((r) => r.roleId === only) : list;
}

function writeList({ holder, form, only }: Place, list: Responsible[] | undefined): void {
  const key = form === 'parties' ? 'responsibleParties' : 'responsibleRoles';
  const next = [...(only ? ((holder[key] ?? []) as Responsible[]).filter((r) => r.roleId !== only) : []), ...(list ?? [])];
  if (next.length > 0) holder[key] = next;
  else delete holder[key];
}

const same = (a: ResponsibleSubject, b: ResponsibleSubject) => a.kind === b.kind && a.id === b.id;
export const findPlace = (type: OscalArtifactType, document: OscalArtifact, subject: ResponsibleSubject): Place | undefined => placesOf(type, document).find((p) => same(p.subject, subject));

/** A copy of the document with who is responsible changed; the same document if it has no such place. */
export function changePlace<T extends OscalArtifact>(type: OscalArtifactType, document: T, subject: ResponsibleSubject, change: ResponsibleChange): T {
  if (!findPlace(type, document, subject)) return document;
  const next = applyResponsible(
    document,
    (d) => listOf(findPlace(type, d, subject)!),
    (d, list) => writeList(findPlace(type, d, subject)!, list),
    change,
  );
  if (subject.kind !== 'assessment') return next;
  // The results named the former assessor until here.
  const former = listOf(findPlace(type, document, subject)!).flatMap((r) => r.partyUuids ?? []);
  const results = withAssessors(document as unknown as AssessmentResults, next as unknown as AssessmentResults);
  return withoutUnusedParties(results as unknown as T, former);
}

/** Its responsibility is settled and nobody said how it is met: TALOS may suggest "implemented", and only suggest it (PO). */
export const suggestsImplemented = (requirement: SspImplementedRequirement, control: Control): boolean =>
  (requirement.responsibleRoles?.length ?? 0) > 0 &&
  controlStatus(requirement, control) === 'unspecified' &&
  peopleParamsOf(control).some((p) => p.kind === 'lead' || p.kind === 'roles' || p.kind === 'officer' || p.kind === 'within');
