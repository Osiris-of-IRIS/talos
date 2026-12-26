/**
 * What an SSP says about its controls, as rows that can go into a file and be found again (ADR-0109 §2): one per component of a control, and
 * one at the system itself where nobody described anything yet. Pure; linear in requirements. Decision IDs: ADR-0109, ADR-0098, ADR-0055.
 */
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { sspRequirements } from '@/data/sspRequirements';
import { MAX_CELL } from '@/data/xlsxWrite';
import { getControlLabel, statementText } from '@/models/controlDisplay';
import { getImplementationStatus, getImplementationStatusRemarks } from '@/models/implementationStatus';
import type { ByComponent, SystemSecurityPlan } from '@/models/ssp';

/** Status (a code), description and the reason: what a file can change. */
export const FIELDS = ['status', 'description', 'remarks'] as const;
export type Values = Record<(typeof FIELDS)[number], string>;

export interface ImplementationRow {
  ssp: { uuid: string; title: string };
  requirementUuid: string;
  control: { id: string; label: string };
  requires: string;
  component: { uuid: string; title: string };
  values: Values;
  /** Why it can only be read. */
  locked?: 'statements' | 'long' | 'component';
}

export const rowKey = (ssp: string, requirement: string, component: string): string => [ssp, requirement, component].join('/');
export const keyOfRow = (row: ImplementationRow): string => rowKey(row.ssp.uuid, row.requirementUuid, row.component.uuid);

/** Programs change line ends and drop spaces at the ends: that is no change of the text. */
export const normalize = (text: string): string => text.normalize('NFC').replace(/\r\n?/g, '\n').trim();

const valuesOf = (by: ByComponent | undefined): Values => ({
  status: (by && getImplementationStatus(by)) ?? '',
  description: by?.description ?? '',
  remarks: (by && getImplementationStatusRemarks(by)) ?? '',
});

/** Those the baseline still asks for. `only`: uuids of requirements. */
export function implementationRows({ uuid, artifact: ssp }: StoredArtifact<SystemSecurityPlan>, index: CatalogIndex, only?: ReadonlySet<string>): ImplementationRow[] {
  const requirements = sspRequirements(index, ssp);
  const components = ssp.systemImplementation?.components ?? [];
  const system = components.find((c) => c.type === 'this-system');
  return (ssp.controlImplementation?.implementedRequirements ?? []).flatMap((requirement): ImplementationRow[] => {
    const { controlId } = requirement;
    if ((only && !only.has(requirement.uuid)) || !requirements.isRequired(controlId)) return [];
    const { control } = requirements.resolve(controlId);
    const inStatements = requirement.statements?.some((s) => s.byComponents?.length) ?? false;
    const described = requirement.byComponents ?? [];
    return (described.length > 0 ? described : [undefined]).map((by) => {
      const component = by ? components.find((c) => c.uuid === by.componentUuid) : system;
      const values = valuesOf(by);
      const locked = inStatements ? 'statements' : !component ? 'component' : FIELDS.some((f) => values[f].length > MAX_CELL) ? 'long' : undefined;
      return {
        ssp: { uuid, title: ssp.metadata.title },
        requirementUuid: requirement.uuid,
        control: { id: controlId, label: control ? `${getControlLabel(control)} ${control.title}` : controlId },
        requires: control ? statementText(control, requirement.setParameters) : '',
        component: { uuid: component?.uuid ?? by?.componentUuid ?? '', title: component?.title ?? '' },
        values,
        ...(locked ? { locked } : {}),
      };
    });
  });
}
