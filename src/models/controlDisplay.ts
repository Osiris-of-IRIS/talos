/**
 * Pure helpers for rendering an OSCAL control consistently. Decision IDs: ADR-0016.
 * (No DOM/React here — the <ControlDisplay> component consumes these.)
 */
import type { Control, Parameter, Part } from './control';

export const STATEMENT_MAX_CHARS = 180;

function propValue(props: { name: string; value: string }[] | undefined, name: string): string | undefined {
  return props?.find((p) => p.name === name)?.value;
}

/** OSCAL's own namespace; a prop without `ns` is in it too. */
const OSCAL_NS = 'http://csrc.nist.gov/ns/oscal';

/**
 * Control label (ADR-0016 §1, amended 2026-12-12): the OSCAL `label` prop — one in OSCAL's
 * namespace, non-blank, trimmed; a label without `class` wins over a classed one (NIST also ships
 * e.g. `class: sp800-53a` variants), else the first classed one — else the control id. New BSI
 * content uses `_{uuid}` ids with the positional label (`SENS.4.1.2`); older content has no label
 * and a readable id, so both show something a person can read.
 */
export function getControlLabel(control: Control): string {
  const labels = (control.props ?? []).filter(
    (p) => p.name === 'label' && (p.ns === undefined || p.ns === OSCAL_NS) && p.value.trim() !== '',
  );
  const label = labels.find((p) => !p.class) ?? labels[0];
  return label ? label.value.trim() : control.id;
}

/** What to show for a `control-id` reference (ADR-0016 §6); rendered by `<ControlRef>`. */
export interface ControlRefDisplay {
  /** visible text: the control's label (else its id), or the raw reference when unresolved */
  text: string;
  /** the resolved control's own id, or the reference when unresolved */
  id: string;
  /** the `control-id` as written in the document (may be the `_{uuid}` alt-identifier form, ADR-0021) */
  reference: string;
  resolved: boolean;
}

export function describeControlRef(reference: string, control: Control | undefined): ControlRefDisplay {
  if (!control) return { text: reference, id: reference, reference, resolved: false };
  return { text: getControlLabel(control), id: control.id, reference, resolved: true };
}

/** Headline text: "{label} {title}". */
export function getControlHeadline(control: Control): string {
  return `${getControlLabel(control)} ${control.title}`.trim();
}

/** The "uuid" shown in the tooltip = the alt-identifier prop (ADR-0016 §4). */
export function getControlAltIdentifier(control: Control): string | undefined {
  return propValue(control.props, 'alt-identifier');
}

/** Concatenated prose of all `statement` parts (usually one). */
export function getStatementProse(control: Control): string {
  return (control.parts ?? [])
    .filter((p) => p.name === 'statement')
    .map((p) => p.prose ?? '')
    .filter(Boolean)
    .join('\n');
}

/**
 * Text-search match against a control's id/alt-identifier/headline/statement-prose, case-
 * insensitive substring — the filter behind `ControlSelectionChecklist` (profile editor + Profile
 * Creation Assistant) and the profile detail page's control filter (T-513, ADR-0032). `control`
 * may be absent (an id that didn't resolve to anything) — matches on the raw id string alone in
 * that case, since there's no title/prose to search.
 */
export function controlMatchesSearch(id: string, control: Control | undefined, needle: string): boolean {
  if (!needle) return true;
  const q = needle.toLowerCase();
  if (!control) return id.toLowerCase().includes(q);
  const haystack = [id, getControlAltIdentifier(control) ?? '', getControlHeadline(control), getStatementProse(control)]
    .join(' \n ')
    .toLowerCase();
  return haystack.includes(q);
}

/** Flatten every part (and nested parts) to `{name, prose}` for the tooltip. */
export function flattenParts(parts: Part[] | undefined): { name: string; prose: string }[] {
  const out: { name: string; prose: string }[] = [];
  for (const p of parts ?? []) {
    if (p.prose) out.push({ name: p.name, prose: p.prose });
    out.push(...flattenParts(p.parts));
  }
  return out;
}

/** Resolve the display value of a param: `< values | label | id >` (ADR-0016 §3). */
export function paramDisplayValue(param: Parameter | undefined, overrideValues?: string[]): string {
  const values = overrideValues && overrideValues.length > 0 ? overrideValues : param?.values;
  const inner = values && values.length > 0 ? values.join(', ') : (param?.label ?? param?.id ?? '?');
  return `< ${inner} >`;
}

export interface Segment {
  type: 'text' | 'param';
  text: string;
  paramId?: string;
}

const INSERT_RE = /\{\{\s*insert:\s*param\s*,\s*([^}\s]+)\s*\}\}/g;

/**
 * Split prose into text/param segments, resolving `{{ insert: param, id }}` insertions to their
 * display value. `setParameters` (from the referencing requirement) overrides param values.
 */
export function toSegments(
  prose: string,
  params: Parameter[] | undefined,
  setParameters?: { paramId: string; values?: string[] }[],
): Segment[] {
  const paramById = new Map((params ?? []).map((p) => [p.id, p]));
  const overrideById = new Map((setParameters ?? []).map((s) => [s.paramId, s.values]));
  const segments: Segment[] = [];
  let lastIndex = 0;
  for (const m of prose.matchAll(INSERT_RE)) {
    const start = m.index ?? 0;
    if (start > lastIndex) segments.push({ type: 'text', text: prose.slice(lastIndex, start) });
    const paramId = m[1]!;
    segments.push({
      type: 'param',
      text: paramDisplayValue(paramById.get(paramId), overrideById.get(paramId)),
      paramId,
    });
    lastIndex = start + m[0].length;
  }
  if (lastIndex < prose.length) segments.push({ type: 'text', text: prose.slice(lastIndex) });
  return segments;
}

/** Truncate a segment list to `max` visible characters, appending an ellipsis if cut. */
export function truncateSegments(segments: Segment[], max: number = STATEMENT_MAX_CHARS): Segment[] {
  const out: Segment[] = [];
  let used = 0;
  for (const seg of segments) {
    if (used >= max) break;
    const remaining = max - used;
    if (seg.text.length <= remaining) {
      out.push(seg);
      used += seg.text.length;
    } else {
      out.push({ ...seg, text: seg.text.slice(0, remaining).trimEnd() + '…' });
      used = max;
      break;
    }
  }
  return out;
}

/** Convenience: resolved + truncated statement segments for display (ADR-0016 §2–§3). */
export function getStatementSegments(
  control: Control,
  setParameters?: { paramId: string; values?: string[] }[],
  max: number = STATEMENT_MAX_CHARS,
): Segment[] {
  return truncateSegments(toSegments(getStatementProse(control), control.params, setParameters), max);
}
