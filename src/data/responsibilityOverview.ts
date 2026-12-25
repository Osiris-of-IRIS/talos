/**
 * Who is responsible for what, read from all documents, and what has nobody (ADR-0099 §6). A duty is one role at one place. What a role
 * has and nobody in particular was named for belongs to everybody who has the role (ADR-0100 §1). Pure apart from `loadWorkspace`;
 * linear in requirements and places. Decision IDs: ADR-0099, ADR-0100, ADR-0098.
 */
import type { Control } from '@/models/control';
import { getControlLabel, getStatementProse, toSegments } from '@/models/controlDisplay';
import { getImplementationStatus, type ControlStatus } from '@/models/implementationStatus';
import type { OscalArtifact, OscalArtifactType, Party } from '@/models/oscalBase';
import type { Directory, Person } from '@/models/people';
import { peopleParamsOf, practiceKey, practiceTitles, responsibilityRows, type PeopleKind } from '@/models/peopleParams';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { peopleOf } from '@/models/responsible';
import { roleTitleIn } from '@/models/roles';
import type { ByComponent, SspImplementedRequirement, SystemSecurityPlan } from '@/models/ssp';
import type { Catalog } from '@/models/catalog';
import { ArtifactRepository } from './artifactRepository';
import type { CatalogIndex } from './catalogResolution';
import type { StoredArtifact } from './db';
import { poamRowsOf } from './poamGeneration';
import { listOf, placesOf, type Place, type ResponsibleSubject } from './responsiblePlaces';
import { sspRequirements, type SspRequirements } from './sspRequirements';
import { loadWorkspaceIndex } from './workspaceIndex';

const TYPES = ['systemSecurityPlan', 'componentDefinition', 'assessmentPlan', 'assessmentResults', 'planOfActionAndMilestones'] as const;

export interface Workspace {
  records: StoredArtifact<OscalArtifact>[];
  index: CatalogIndex;
  /** Titles of practices and families by their key. */
  titles?: ReadonlyMap<string, string>;
}

export async function loadWorkspace(): Promise<Workspace> {
  const [index, catalogs, ...records] = await Promise.all([
    loadWorkspaceIndex(),
    ArtifactRepository.forType<Catalog>('catalog').getAll(),
    ...TYPES.map((type) => ArtifactRepository.forType<OscalArtifact>(type).getAll()),
  ]);
  return { index, titles: practiceTitles(catalogs.map((c) => c.artifact)), records: records.flat() };
}

export interface DocumentRef {
  type: OscalArtifactType;
  uuid: string;
  title: string;
}
export interface Duty {
  id: string;
  document: DocumentRef;
  subject: ResponsibleSubject;
  roleId: string;
  /** As the document calls it. */
  roleTitle?: string;
  /** Who was named. Nobody: everybody who has the role. */
  people: Party[];
  title: string;
  controlId?: string;
  /** What the control says, with its values. */
  requires?: string;
  practice?: string;
  /** It is about the tasks of the whole practice. */
  leads?: boolean;
  status?: ControlStatus;
  /** What an answer can describe: the only component there is, or the system itself where nothing is described yet. */
  implementation?: { component: { uuid: string; title: string }; status?: string; description: string };
  /** `YYYY-MM-DD`. */
  due?: string;
}

/** A draft may lack any part. */
const requirementsOf = (ssp: SystemSecurityPlan) => ssp.controlImplementation?.implementedRequirements ?? [];

const RESPONSIBLE: readonly PeopleKind[] = ['lead', 'roles', 'officer', 'within'];
const makesResponsible = (control: Control) => peopleParamsOf(control).some((p) => RESPONSIBLE.includes(p.kind));
const leadsPractice = (control: Control) => peopleParamsOf(control).some((p) => p.kind === 'lead' || p.kind === 'roles');

function implementationOf(ssp: SystemSecurityPlan, requirement: SspImplementedRequirement, one?: ByComponent): Duty['implementation'] {
  if (requirement.statements?.some((s) => s.byComponents?.length)) return undefined;
  const all = requirement.byComponents ?? [];
  const by = one ?? (all.length === 1 ? all[0] : undefined);
  if (!by && all.length > 0) return undefined;
  const components = ssp.systemImplementation?.components ?? [];
  const component = components.find((c) => (by ? c.uuid === by.componentUuid : c.type === 'this-system'));
  if (!component) return undefined;
  const status = by && getImplementationStatus(by);
  return { component: { uuid: component.uuid, title: component.title }, ...(status ? { status } : {}), description: by?.description ?? '' };
}

/** What the place is about; undefined if it asks nothing any more. */
type Describe = (place: Place) => Partial<Duty> | undefined;

function describeSsp(ssp: SystemSecurityPlan, requirements: SspRequirements): Describe {
  const byId = new Map(requirementsOf(ssp).flatMap((r) => [[r.uuid, { r }] as const, ...(r.byComponents ?? []).map((b) => [b.uuid, { r, b }] as const)]));
  return ({ subject, name }) => {
    if (subject.kind !== 'requirement' && subject.kind !== 'by-component') return { title: name };
    const { r, b } = byId.get(subject.id!) as { r: SspImplementedRequirement; b?: ByComponent };
    if (!requirements.isRequired(r.controlId)) return undefined;
    const { control } = requirements.resolve(r.controlId);
    const label = control ? getControlLabel(control) : r.controlId;
    const implementation = implementationOf(ssp, r, b);
    return {
      title: control ? `${label} ${control.title}` : r.controlId,
      controlId: r.controlId,
      practice: practiceKey(label),
      status: requirements.statusOf(r),
      ...(control ? { requires: toSegments(getStatementProse(control), control.params, r.setParameters).map((s) => s.text).join(''), leads: subject.kind === 'requirement' && leadsPractice(control) } : {}),
      ...(implementation ? { implementation } : {}),
    };
  };
}

function describePoam(poam: PlanOfActionAndMilestones): Describe {
  const rows = new Map(poamRowsOf(poam, () => undefined).map((r) => [r.key, r]));
  return ({ subject, name }) => {
    const row = rows.get(subject.id!);
    return row && row.status !== 'closed' ? { title: name, ...(row.due ? { due: row.due } : {}) } : undefined;
  };
}

const refOf = ({ type, uuid, artifact }: StoredArtifact<OscalArtifact>): DocumentRef => ({ type, uuid, title: artifact.metadata.title });
export const dutyId = (documentUuid: string, { kind, id = '' }: ResponsibleSubject, roleId: string): string => [documentUuid, kind, id, roleId].join('/');

export function readDuties({ records, index }: Workspace): Duty[] {
  const found = records.flatMap((record) => {
    const { type, artifact } = record;
    const describe: Describe =
      type === 'systemSecurityPlan'
        ? describeSsp(artifact as SystemSecurityPlan, sspRequirements(index, artifact as SystemSecurityPlan))
        : type === 'planOfActionAndMilestones'
          ? describePoam(artifact as PlanOfActionAndMilestones)
          : ({ name }) => ({ title: name });
    return placesOf(type, artifact).flatMap((place): Duty[] => {
      const list = listOf(place);
      const about = list.length > 0 ? describe(place) : undefined;
      if (!about) return [];
      return list.map((entry) => {
        const roleTitle = roleTitleIn(artifact.metadata, entry.roleId);
        return {
          title: place.name,
          ...about,
          id: dutyId(record.uuid, place.subject, entry.roleId),
          document: refOf(record),
          subject: place.subject,
          roleId: entry.roleId,
          ...(roleTitle ? { roleTitle } : {}),
          people: peopleOf({ metadata: artifact.metadata, list }, entry),
        };
      });
    });
  });
  // A component may repeat what its requirement says: that is one duty.
  const key = (d: Duty) => [d.document.uuid, d.controlId, d.roleId, ...d.people.map((p) => p.uuid)].join('/');
  const required = new Set(found.filter((d) => d.subject.kind === 'requirement').map(key));
  return found.filter((d) => d.subject.kind !== 'by-component' || !required.has(key(d)));
}
export const loadDuties = async (): Promise<Duty[]> => readDuties(await loadWorkspace());

export const dutiesOf = (person: Pick<Person, 'uuid' | 'roleIds'>, duties: readonly Duty[]): Duty[] =>
  duties.filter((d) => (d.people.length > 0 ? d.people.some((p) => p.uuid === person.uuid) : person.roleIds.includes(d.roleId)));

const sspsOf = ({ records }: Workspace) => records.filter((r): r is StoredArtifact<SystemSecurityPlan> => r.type === 'systemSecurityPlan');

export interface PracticeState {
  key: string;
  title: string;
  /** One of the controls asks who does the tasks of the practice. */
  asksLead: boolean;
  lead: Duty[];
  /** Duties beside the tasks of the practice. */
  further: number;
  /** Controls that ask for somebody and have nobody in any SSP. */
  missing: Control[];
}

/** The practices or families the SSPs have controls of that name people. */
export function practicesOf(workspace: Workspace, duties: readonly Duty[]): PracticeState[] {
  const asked = new Set<string>();
  for (const { artifact } of sspsOf(workspace)) {
    const requirements = sspRequirements(workspace.index, artifact);
    for (const { controlId } of requirementsOf(artifact)) {
      const { control } = requirements.resolve(controlId);
      if (control && requirements.isRequired(controlId)) asked.add(control.id);
    }
  }
  const controls = workspace.index.catalogs.flatMap((c) => [...new Set(c.controlsById.values())]).filter((c) => asked.delete(c.id));
  const rows = responsibilityRows(controls, workspace.titles ?? new Map());
  // Who runs a component that helps is not who the control asks for.
  const assigned = new Set(duties.filter((d) => d.subject.kind === 'requirement').map((d) => d.controlId));
  return rows.map((row) => {
    const params = [row.lead, row.officer, ...row.within].filter((p) => p !== undefined);
    const keys = new Set([row.key, ...params.map((p) => practiceKey(getControlLabel(p.control)))]);
    const own = duties.filter((d) => d.practice !== undefined && keys.has(d.practice));
    const lead = own.filter((d) => d.leads);
    return { key: row.key, title: row.title, asksLead: row.lead !== undefined, lead, further: own.length - lead.length, missing: params.map((p) => p.control).filter((c) => !assigned.has(c.id)) };
  });
}

export interface RoleUse {
  id: string;
  title?: string;
  duties: number;
  /** Who has it, by the list of people and by name in a document. */
  people: string[];
}
export function rolesInUse(duties: readonly Duty[], { roles, people }: Directory): RoleUse[] {
  const uses = new Map<string, RoleUse>();
  for (const duty of duties) {
    const title = duty.roleTitle ?? roles.find((r) => r.id === duty.roleId)?.title;
    const use = uses.get(duty.roleId) ?? { id: duty.roleId, ...(title ? { title } : {}), duties: 0, people: people.filter((p) => p.roleIds.includes(duty.roleId)).map((p) => p.name) };
    use.duties++;
    use.people = [...new Set([...use.people, ...duty.people.map((p) => p.name ?? p.uuid)])];
    uses.set(duty.roleId, use);
  }
  return [...uses.values()].sort((a, b) => b.duties - a.duties);
}

export interface Gap {
  kind: 'responsibilities' | 'system' | 'assessment' | 'poam' | 'role';
  count: number;
  document?: DocumentRef;
  /** The role nobody has. */
  name?: string;
}

/** What has nobody. A control that names nobody is no gap: whoever does the tasks of its practice does it. */
export function gapsOf(workspace: Workspace, duties: readonly Duty[], directory: Directory): Gap[] {
  const gaps = workspace.records.flatMap((record): Gap[] => {
    const document = refOf(record);
    const gap = (kind: Gap['kind'], count: number): Gap[] => (count > 0 ? [{ kind, count, document }] : []);
    switch (record.type) {
      case 'systemSecurityPlan': {
        const ssp = record.artifact as SystemSecurityPlan;
        const requirements = sspRequirements(workspace.index, ssp);
        const open = requirementsOf(ssp).filter((r) => {
          const { control } = requirements.resolve(r.controlId);
          return control && !r.responsibleRoles?.length && requirements.isRequired(r.controlId) && makesResponsible(control);
        });
        return [...gap('responsibilities', open.length), ...gap('system', ssp.systemCharacteristics?.responsibleParties?.length ? 0 : 1)];
      }
      case 'planOfActionAndMilestones':
        return gap('poam', poamRowsOf(record.artifact as PlanOfActionAndMilestones, () => undefined).filter((r) => r.status !== 'closed' && !r.owner && !r.ownerRole).length);
      case 'assessmentResults':
        return gap('assessment', placesOf(record.type, record.artifact).filter((p) => listOf(p).length === 0).length);
      default:
        return [];
    }
  });
  const nobody = rolesInUse(duties.filter((d) => d.people.length === 0), directory).filter((r) => r.people.length === 0);
  return [...gaps, ...nobody.map((r): Gap => ({ kind: 'role', count: r.duties, name: r.title ?? r.id }))];
}
