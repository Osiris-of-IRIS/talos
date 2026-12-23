/**
 * What a BSI document says about its scope — target group, norm, product — and its review status, all
 * metadata props (ADR-0069, ADR-0088). TALOS reads every spelling BSI has used and writes today's name and
 * namespace when a field is edited. The review status is only read (PO 2026-12-22). Pure.
 *
 * The library index generator (`tools/libraryLayout.mjs`, plain Node) has its own copy of the names;
 * TEST-SCOPE-01 pins the two together.
 */
import type { Prop } from './oscalBase';
import { BSI_PROPERTY_NS, isBsiNamespace } from './bsiFindings';

export const SCOPE_FIELDS = ['targetAudience', 'norm', 'product', 'securityLevel', 'targetObjects'] as const;
export type ScopeField = (typeof SCOPE_FIELDS)[number];
/** What BSI allows for each document type (ADR-0088). */
export const PROFILE_SCOPE: readonly ScopeField[] = SCOPE_FIELDS;
export const COMPONENT_DEFINITION_SCOPE: readonly ScopeField[] = ['targetAudience', 'norm', 'product'];

/** Today's name first, then the ones BSI lists as outdated. */
export const SCOPE_PROP_NAMES: Record<ScopeField, readonly [string, ...string[]]> = {
  targetAudience: ['scope_target_audience', 'scope-audience', 'target-audience'],
  norm: ['scope_implements_norm', 'scope-norm', 'norm'],
  product: ['scope_product', 'scope-product', 'product'],
  securityLevel: ['scope_security_level'],
  targetObjects: ['scope-target-objects'],
};

/** BSI's recommended target groups; any other text is fine. */
export const TARGET_AUDIENCES = ['Bundesbehörden', 'Landesbehörden', 'KRITIS', 'KMU', 'Verbraucher'] as const;

const OSCAL_NS = /^https?:\/\/csrc\.nist\.gov\/ns\/oscal(\/|$)/;

/** Outdated names are common words (`norm`, `product`): in someone else's namespace they are not BSI's. */
const isField = (field: ScopeField) => (p: Prop) => {
  const [current, ...outdated] = SCOPE_PROP_NAMES[field];
  if (p.name === current) return true;
  return outdated.includes(p.name) && (p.ns === undefined || isBsiNamespace(p.ns) || OSCAL_NS.test(p.ns));
};

/** The field's value, several props joined with a comma; '' when there is none. */
export function getScope(props: readonly Prop[] | undefined, field: ScopeField): string {
  return (props ?? [])
    .filter(isField(field))
    .map((p) => p.value.trim())
    .filter(Boolean)
    .join(', ');
}

/** `props` with the field as one BSI prop, in the place of the first one it had; blank removes it. */
export function withScope(props: readonly Prop[] | undefined, field: ScopeField, value: string): Prop[] {
  const all = props ?? [];
  const matches = isField(field);
  const first = all.find(matches);
  const text = value.trim();
  const own = { ...first, name: SCOPE_PROP_NAMES[field][0], value: text, ns: BSI_PROPERTY_NS };
  if (!text) return all.filter((p) => !matches(p));
  if (!first) return [...all, own];
  return all.filter((p) => p === first || !matches(p)).map((p) => (p === first ? own : p));
}

/** BSI's `review-status`: `draft`, `in_review`, `approved`, or whatever else the document says. */
export function getReviewStatus(props: readonly Prop[] | undefined): string | undefined {
  return props?.find((p) => p.name === 'review-status' && isBsiNamespace(p.ns) && p.value.trim() !== '')?.value.trim();
}

const isReferenceCatalog = (p: Prop) => p.name === 'scope' && isBsiNamespace(p.ns);

/** A component-definition's `scope`: `#<uuid>` of the resource of the catalog it refers to. */
export function getReferenceCatalog(props: readonly Prop[] | undefined): string | undefined {
  return props?.find(isReferenceCatalog)?.value.trim() || undefined;
}

/** `props` with this reference catalog; '' removes it. */
export function withReferenceCatalog(props: readonly Prop[] | undefined, href: string): Prop[] {
  const rest = (props ?? []).filter((p) => !isReferenceCatalog(p));
  return href ? [...rest, { name: 'scope', value: href, ns: BSI_PROPERTY_NS }] : rest;
}
