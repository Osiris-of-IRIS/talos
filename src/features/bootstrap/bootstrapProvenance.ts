/**
 * Correlation-key provenance for bootstrap-generated SSPs (ADR-0026). Re-running the assistant
 * must update, not duplicate, previously-generated SSPs — each generated SSP's
 * `system-characteristics.props` carries a TALOS-namespaced `bootstrap-source` prop (ADR-0044)
 * naming the asset (or the ISMS sentinel) it was generated from, like the component-import
 * provenance props (ADR-0023, `componentImport.ts`).
 */
import type { Prop } from '@/models/oscalBase';
import { TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import type { StoredArtifact } from '@/data/db';
import type { SystemSecurityPlan } from '@/models/ssp';

/** Correlation key for the single BSI-style "ISMS as a whole" SSP. */
export const ISMS_CORRELATION_KEY = 'isms';

/** Correlation key for a per-asset generated SSP. */
export function assetCorrelationKey(assetId: string): string {
  return `asset:${assetId}`;
}

/** Set (replacing any existing TALOS one) the `bootstrap-source` prop. */
export function withBootstrapSource(props: Prop[] | undefined, correlationKey: string): Prop[] {
  return withTalosProp(props, TALOS_PROP.bootstrapSource, correlationKey);
}

/** The correlation key; a `bootstrap-source` prop without the TALOS `ns` does not count (ADR-0044). */
export function getBootstrapSource(props: Prop[] | undefined): string | undefined {
  return getTalosProp(props, TALOS_PROP.bootstrapSource);
}

/** Find a previously bootstrap-generated SSP by its correlation key, for idempotent re-run. */
export function findSspByCorrelationKey(
  ssps: StoredArtifact<SystemSecurityPlan>[],
  correlationKey: string,
): StoredArtifact<SystemSecurityPlan> | undefined {
  return ssps.find(
    (r) => getBootstrapSource(r.artifact.systemCharacteristics.props) === correlationKey,
  );
}
