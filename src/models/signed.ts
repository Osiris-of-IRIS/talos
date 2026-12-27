/** Who decides about a risk, and how a document names them (ADR-0103 §4, ADR-0101 §5). Pure. Decision IDs: ADR-0101, ADR-0103, ADR-0114. */
import type { OscalArtifact, Party } from './oscalBase';
import { withRole } from './roles';

export const RISK_OWNER = 'risk-owner';
/** The management of the institution, who answers for what remains (ADR-0103 §4). */
export const MANAGEMENT = 'authorizing-official';
export type Decider = typeof RISK_OWNER | typeof MANAGEMENT;
/** Text of the document, not translated. */
const TITLES: Record<Decider, string> = { [RISK_OWNER]: 'Risk owner', [MANAGEMENT]: 'Management (authorizing official)' };

/** Puts the person and their role into the document, one person of a name; returns who made an entry in a log. Changes `document`. */
export function signedBy(document: Pick<OscalArtifact, 'metadata'>, party: Party, roleId: Decider): { partyUuid: string; roleId: Decider }[] {
  const { parties = [] } = document.metadata;
  const known = parties.find((p) => p.uuid === party.uuid) ?? parties.find((p) => p.type === 'person' && p.name === party.name) ?? parties.find((p) => p.name === party.name);
  const metadata = withRole(document.metadata, { id: roleId, title: TITLES[roleId] });
  document.metadata = known ? metadata : { ...metadata, parties: [...(metadata.parties ?? []), party] };
  return [{ partyUuid: known?.uuid ?? party.uuid, roleId }];
}
