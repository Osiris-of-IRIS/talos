/**
 * The one rule for naming an OSCAL control or group to a person (ADR-0016 §1, amended 2026-12-19):
 * its label, else its id. BSI's ids are `_{uuid}` and mean nothing to a reader; the label (`ASST.1.1`)
 * does. Use it wherever the UI names a control or group — for display only: references and input
 * fields keep the id, because labels move between controls (ADR-0055 §1). Pure.
 * Decision IDs: ADR-0016, ADR-0055.
 */
import type { Prop } from './oscalBase';

export interface Identified {
  id?: string;
  props?: readonly Prop[];
}

/** OSCAL's own namespace; a prop without `ns` is in it too. */
const OSCAL_NS = 'http://csrc.nist.gov/ns/oscal';
/**
 * BSI's namespace in its current and former spellings. OSCAL 1.2.3 allows no plain `label` on a
 * profile group, so BSI writes it here — and the catalogs it resolves from such profiles keep it.
 */
const BSI_NS =
  /^https:\/\/(bsi\.bund\.de\/(ns\/sdt|custom)|github\.com\/(BSI-Bund\/Stand-der-Technik-Bibliothek|Stand-der-Technik\/Bibliothek)\/(tree|blob)\/main\/(documentation|Dokumentation)\/namespaces)\/?$/;

/** The label: OSCAL's before BSI's; within each, one without `class` before NIST's classed variants. */
export function getLabel(props: readonly Prop[] | undefined): string | undefined {
  const labels = (props ?? []).filter((p) => p.name === 'label' && typeof p.value === 'string' && p.value.trim() !== '');
  const oscal = labels.filter((p) => p.ns === undefined || p.ns === OSCAL_NS);
  const candidates = oscal.length > 0 ? oscal : labels.filter((p) => p.ns !== undefined && BSI_NS.test(p.ns));
  return (candidates.find((p) => !p.class) ?? candidates[0])?.value.trim();
}

interface LabelledPart extends Identified {
  parts?: readonly LabelledPart[];
}

/** The labels on the way to a statement ("a. 1."), else its id. */
export function getStatementName(statementId: string, parts: readonly LabelledPart[] | undefined): string {
  const path = (list: readonly LabelledPart[] | undefined, above: string[]): string[] | undefined => {
    for (const part of list ?? []) {
      const label = getLabel(part.props);
      const here = label ? [...above, label] : above;
      const found = part.id === statementId ? here : path(part.parts, here);
      if (found) return found;
    }
    return undefined;
  };
  return path(parts, [])?.join(' ') || statementId;
}

/** Label, else id; undefined only for a group that has neither. */
export function getReadableId(item: Identified & { id: string }): string;
export function getReadableId(item: Identified): string | undefined;
export function getReadableId(item: Identified): string | undefined {
  return getLabel(item.props) ?? item.id;
}

/**
 * A parameter's name: its label, else its id. Unlike a control's, a parameter's label is the field
 * `label` and describes the value ("a certain period"), so it is not unique: keep the id on hover.
 */
export function getParamName(param: { id: string; label?: string }): string {
  return param.label?.trim() || param.id;
}

/** "{label or id} {title}". */
export function getReadableHeadline(item: Identified & { title: string }): string {
  return `${getReadableId(item) ?? ''} ${item.title}`.trim();
}
