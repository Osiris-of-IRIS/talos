/**
 * TALOS-namespaced props (ADR-0044; PO decisions 2026-11-16, 2026-11-18, 2026-12-07 Q1).
 *
 * Every prop TALOS itself defines carries `ns` = {@link TALOS_NS}. In OSCAL a prop without `ns` is
 * in the NIST namespace, where the metaschema restricts prop names per element (`allow-other="no"`
 * in many places) — so a TALOS prop without `ns` is a NIST-namespace prop NIST never defined. The
 * names themselves stay unchanged (the namespace already makes them unique).
 *
 * This module is the only place the TALOS prop names are spelled out (guarded by TEST-NS-01).
 * Readers are strict: a prop counts as TALOS's only with both the name and the TALOS `ns` — a
 * same-named prop without `ns` or in another namespace belongs to someone else, is ignored, and is
 * kept untouched when TALOS writes its own (no old form, PO 2026-11-16).
 *
 * NIST- or BSI-defined props TALOS reads or writes (inventory-item `asset-id`/`asset-type`/…, BSI
 * `tags`, `sec_level`, `threats`, `target_object_categories`) are not TALOS props and stay as they
 * are. Decision IDs: ADR-0044.
 */
import type { Prop } from './oscalBase';

/** The TALOS prop namespace URI (PO decision 2026-11-18). */
export const TALOS_NS = 'https://osiris-of-iris.github.io/talos/ns';

/** Every prop TALOS defines. */
export const TALOS_PROP = {
  /** SSP system component: the component-definition it was imported from (ADR-0023 §2). */
  sourceComponentDefinitionUuid: 'source-component-definition-uuid',
  /** SSP system component: the component within that component-definition (ADR-0023 §2). */
  sourceComponentUuid: 'source-component-uuid',
  /** SSP system component: content hash at import, for staleness (ADR-0023 §2). */
  sourceSnapshot: 'source-snapshot',
  /** SSP `system-characteristics` and generated profile `metadata`: bootstrap correlation key (ADR-0026, ADR-0053). */
  bootstrapSource: 'bootstrap-source',
  /** SSP `metadata`: comma-separated SSP group uuids (ADR-0037). */
  groups: 'groups',
} as const;

export type TalosPropName = (typeof TALOS_PROP)[keyof typeof TALOS_PROP];

/** True when `prop` is TALOS's own prop (named `name`, when given). */
export function isTalosProp(prop: Prop, name?: TalosPropName): boolean {
  return prop.ns === TALOS_NS && (name === undefined || prop.name === name);
}

/** The value of TALOS's own prop `name`, if present. */
export function getTalosProp(props: readonly Prop[] | undefined, name: TalosPropName): string | undefined {
  return props?.find((p) => isTalosProp(p, name))?.value;
}

/** `props` without TALOS's own prop `name` (foreign props of the same name are kept). */
export function withoutTalosProp(props: readonly Prop[] | undefined, name: TalosPropName): Prop[] {
  return (props ?? []).filter((p) => !isTalosProp(p, name));
}

/** `props` with TALOS's own prop `name` set to `value` (replacing an earlier one, appended last). */
export function withTalosProp(props: readonly Prop[] | undefined, name: TalosPropName, value: string): Prop[] {
  return [...withoutTalosProp(props, name), { name, value, ns: TALOS_NS }];
}
