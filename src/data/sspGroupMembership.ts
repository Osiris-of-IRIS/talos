/**
 * An SSP's group membership (T-512, ADR-0037, human supervisor decision): a single TALOS-namespaced
 * (ADR-0044) `metadata.props[name="groups"]` entry holding a comma-separated list of `SspGroup` uuids — same
 * shape as a control's `tags` prop (`controlTags.ts`), chosen specifically so group membership
 * round-trips through OSCAL export/import as ordinary metadata (unlike `system-characteristics`,
 * which is SSP-specific), not a TALOS-only side channel. An SSP can belong to several groups at
 * once (the prop holds every uuid, not just one).
 */
import type { SystemSecurityPlan } from '@/models/ssp';
import { TALOS_PROP, getTalosProp, withTalosProp, withoutTalosProp } from '@/models/talosProps';
import { parseCommaList } from './commaList';

/** Group uuids; a `groups` prop without the TALOS `ns` belongs to someone else and is ignored. */
export function getSspGroupIds(ssp: SystemSecurityPlan): string[] {
  const raw = getTalosProp(ssp.metadata.props, TALOS_PROP.groups);
  return raw ? parseCommaList(raw) : [];
}

/** Mutates `ssp.metadata.props` in place (matches this codebase's other in-place prop setters,
 * e.g. `withBootstrapSource` returns a new array but is always assigned back by its one caller —
 * here callers already work against a `structuredClone`d draft, so in-place is the simpler fit). */
export function setSspGroupIds(ssp: SystemSecurityPlan, groupUuids: string[]): void {
  ssp.metadata.props =
    groupUuids.length > 0
      ? withTalosProp(ssp.metadata.props, TALOS_PROP.groups, groupUuids.join(', '))
      : withoutTalosProp(ssp.metadata.props, TALOS_PROP.groups);
}
