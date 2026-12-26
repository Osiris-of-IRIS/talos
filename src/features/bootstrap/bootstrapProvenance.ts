/**
 * Correlation-key provenance for bootstrap-generated SSPs and baseline profiles (ADR-0026,
 * ADR-0053). Re-running the assistant must update, not duplicate, what it generated before — each
 * generated SSP's `system-characteristics.props` carries a TALOS-namespaced `bootstrap-source` prop
 * (ADR-0044) naming the asset (or the ISMS sentinel) it was generated from; each generated profile's
 * `metadata.props` carries the same prop naming its target-object category (or the ISMS sentinel).
 */
import type { Prop } from '@/models/oscalBase';
import { BOOTSTRAP_OF_ALL, TALOS_PROP, getTalosProp, withTalosProp } from '@/models/talosProps';
import type { StoredArtifact } from '@/data/db';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { Profile } from '@/models/profile';

/** Correlation key for the single BSI-style "ISMS as a whole" SSP. */
export const ISMS_CORRELATION_KEY = BOOTSTRAP_OF_ALL.isms;

/** Correlation key for the one BSI-style SSP of all information and data (ADR-0108 §5). */
export const INFORMATION_CORRELATION_KEY = BOOTSTRAP_OF_ALL.information;

/** Correlation key for a per-asset generated SSP. */
export function assetCorrelationKey(assetId: string): string {
  return `asset:${assetId}`;
}

/** Correlation key for a BSI-style baseline profile of one target-object category (ADR-0053 §1). */
export function categoryCorrelationKey(categoryUuid: string): string {
  return `category:${categoryUuid}`;
}

/** Correlation key for the shared include-all profile of one catalog (Single System, ADR-0054 §6). */
export function catalogCorrelationKey(catalogUuid: string): string {
  return `catalog:${catalogUuid}`;
}

/** Correlation key of the profile that holds the responsibilities on top of a picked baseline (ADR-0099 §2). */
export const RESPONSIBILITIES_PREFIX = 'responsibilities:';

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

/** Find a previously generated baseline profile by its correlation key (ADR-0053 §1). */
export function findProfileByCorrelationKey(
  profiles: StoredArtifact<Profile>[],
  correlationKey: string,
): StoredArtifact<Profile> | undefined {
  return profiles.find((r) => getBootstrapSource(r.artifact.metadata.props) === correlationKey);
}
