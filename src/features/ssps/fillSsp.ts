/**
 * Answer once (ADR-0102 §1): what a component-definition says about a control fills the SSPs that use the component. Only controls the
 * SSP has, and only where nobody described anything yet. The definition says how a control is met, not that it is met here: the
 * status stays open unless the user chooses one. People of the definition are not those of this system: only their roles are taken over.
 * O(components × their requirements). Pure. Decision IDs: ADR-0102, ADR-0063, ADR-0051.
 */
import { normalizeControlIdKey } from '@/data/catalogResolution';
import { componentSourceRecord, getComponentProvenance } from '@/data/componentSource';
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition, ImplementedRequirement } from '@/models/componentDefinition';
import type { Control, Parameter } from '@/models/control';
import type { ImplementationStatus } from '@/models/implementationStatus';
import type { Role } from '@/models/oscalBase';
import { getStatementName } from '@/models/readableId';
import { roleTitleIn, withRole } from '@/models/roles';
import type { SystemSecurityPlan } from '@/models/ssp';
import { paramEditState, withSetParameterValues, type SetParameterList } from '@/models/sspParameters';

export interface FillProposal {
  /** The same for the same place of the SSP. */
  id: string;
  controlId: string;
  requirementUuid: string;
  component: { uuid: string; title: string };
  /** Title of the component-definition. */
  source: string;
  description: string;
  /** Values for parameters the profile leaves open. */
  parameters: { paramId: string; values: string[] }[];
  roles: Pick<Role, 'id' | 'title'>[];
}

/** The description of the requirement, then those of its statements by their labels. */
function textOf({ description, statements }: ImplementedRequirement, control: Control | undefined): string {
  const parts = (statements ?? []).filter((s) => s.description?.trim()).map((s) => `${getStatementName(s.statementId, control?.parts)} ${s.description!.trim()}`);
  return [description?.trim(), ...parts].filter(Boolean).join('\n\n');
}

/** Values for the control's own parameters that are still open; the later list wins. */
function openParameters(control: Control | undefined, ...lists: (SetParameterList | undefined)[]): FillProposal['parameters'] {
  const open = (control?.params ?? []).filter((p: Parameter) => paramEditState(p).mode !== 'fixed').map((p) => p.id);
  const values = new Map(lists.flatMap((list) => list ?? []).filter((p) => open.includes(p.paramId) && p.values?.length).map((p) => [p.paramId, [...p.values!]]));
  return [...values].map(([paramId, v]) => ({ paramId, values: v }));
}

/** `resolve`: the control as the profile of the SSP tailors it; `isRequired`: neither withdrawn nor dropped (ADR-0055). */
export function fillProposals(
  ssp: SystemSecurityPlan,
  componentDefinitions: readonly StoredArtifact<ComponentDefinition>[],
  resolve: (controlId: string) => Control | undefined,
  isRequired: (controlId: string) => boolean = () => true,
): FillProposal[] {
  const requirements = new Map(ssp.controlImplementation.implementedRequirements.map((r) => [normalizeControlIdKey(r.controlId), r]));
  return ssp.systemImplementation.components.flatMap((component) => {
    const record = componentSourceRecord(component, ssp.backMatter, componentDefinitions);
    const from = record?.artifact.components?.find((c) => c.uuid === getComponentProvenance(component)?.componentUuid);
    if (!record || !from) return [];
    const { metadata } = record.artifact;
    // The first description of a control counts, as when a component is chosen by hand (ADR-0028).
    const found = new Map<string, FillProposal>();
    for (const implementation of from.controlImplementations ?? []) {
      for (const said of implementation.implementedRequirements) {
        const key = normalizeControlIdKey(said.controlId);
        const requirement = requirements.get(key);
        if (!requirement || found.has(key) || !isRequired(requirement.controlId)) continue;
        if (requirement.byComponents?.some((b) => b.componentUuid === component.uuid && b.description?.trim())) continue;
        const control = resolve(requirement.controlId);
        const description = textOf(said, control);
        if (!description) continue;
        found.set(key, {
          id: `${requirement.uuid}|${component.uuid}`,
          controlId: requirement.controlId,
          requirementUuid: requirement.uuid,
          component: { uuid: component.uuid, title: component.title },
          source: metadata.title,
          description,
          parameters: openParameters(control, implementation.setParameters, said.setParameters),
          roles: (said.responsibleRoles ?? []).map(({ roleId }) => ({ id: roleId, title: roleTitleIn(metadata, roleId) ?? roleId })),
        });
      }
    }
    return [...found.values()];
  });
}

/** A copy with the proposals written; `status`: for those that have none. */
export function withFilled(ssp: SystemSecurityPlan, proposals: readonly FillProposal[], status?: ImplementationStatus): SystemSecurityPlan {
  const next = structuredClone(ssp);
  const requirements = new Map(next.controlImplementation.implementedRequirements.map((r) => [r.uuid, r]));
  for (const { requirementUuid, component, description, parameters, roles } of proposals) {
    const requirement = requirements.get(requirementUuid);
    if (!requirement) continue;
    const list = (requirement.byComponents ??= []);
    let by = list.find((b) => b.componentUuid === component.uuid);
    if (!by) list.push((by = { uuid: globalThis.crypto.randomUUID(), componentUuid: component.uuid, description }));
    by.description = description;
    for (const { paramId, values } of parameters) {
      if (!by.setParameters?.some((p) => p.paramId === paramId)) by.setParameters = withSetParameterValues(by.setParameters, paramId, values);
    }
    for (const role of roles) {
      next.metadata = withRole(next.metadata, role);
      if (!by.responsibleRoles?.some((r) => r.roleId === role.id)) by.responsibleRoles = [...(by.responsibleRoles ?? []), { roleId: role.id }];
    }
    if (status && !by.implementationStatus) by.implementationStatus = { state: status };
  }
  return next;
}
