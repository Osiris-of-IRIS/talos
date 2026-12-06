/**
 * Apply generated bootstrap plans to the workspace `ssps` store (ADR-0026): idempotent —
 * re-running the assistant updates a previously-generated SSP (matched by its `bootstrap-source`
 * correlation-key prop) in place, rather than creating a duplicate. Only
 * `system-characteristics`/`control-implementation` are overwritten; everything else an editor
 * added by hand (system-implementation components, back-matter, metadata) is preserved.
 * A created SSP gets the user's default creator (ADR-0033) and — when the user setting is on — the
 * `this-system` component (ADR-0041, ADR-0023 amendment), exactly like one created in the editor.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { loadUserSettings } from '@/data/userSettingsStore';
import { applyDefaultCreator } from '@/data/defaultCreator';
import type { UserSettings } from '@/models/userSettings';
import { withThisSystemComponent } from '@/features/ssps/thisSystem';
import { uuidSystemId, type SystemCharacteristics, type SystemId, type SystemSecurityPlan } from '@/models/ssp';
import { createBlankSsp } from '@/features/ssps/blank';
import { findSspByCorrelationKey } from './bootstrapProvenance';
import type { BootstrapSspPlan } from './planBuilders';

export interface ApplyResult {
  created: number;
  updated: number;
}

/** Plans carry no system id (they are pure and do not know the SSP's uuid). Keep the SSP's existing
 * ids on a re-run — a system id must stay stable — or seed the SSP's uuid, so `system-ids` is never
 * empty (valid by construction, ADR-0040). */
function withSystemIds(sc: SystemCharacteristics, existing: SystemId[] | undefined, sspUuid: string): SystemCharacteristics {
  if (sc.systemIds.length > 0) return sc;
  return { ...sc, systemIds: existing && existing.length > 0 ? existing : [uuidSystemId(sspUuid)] };
}

/** Write one plan (create or update), returning which it did. Each plan targets a distinct SSP
 * record (unique correlation key per batch), so these writes have no ordering dependency on
 * each other and can run concurrently. */
async function applyOnePlan(
  repo: ArtifactRepository<SystemSecurityPlan>,
  existing: StoredArtifact<SystemSecurityPlan>[],
  plan: BootstrapSspPlan,
  settings: UserSettings,
): Promise<'created' | 'updated'> {
  // metadata.title is the document title shown everywhere (list pages, filenames) — distinct
  // from system-characteristics.system-name, but there's no user typing a separate one in for a
  // generated SSP, so mirror the system name into it. Set on update too, so a re-run heals a
  // title that drifted (e.g. the asset was renamed) or was never set (pre-fix data).
  const title = plan.systemCharacteristics.systemName;
  const match = findSspByCorrelationKey(existing, plan.correlationKey);
  if (match) {
    await repo.update(match.uuid, {
      ...match.artifact,
      metadata: { ...match.artifact.metadata, title },
      systemCharacteristics: withSystemIds(
        plan.systemCharacteristics,
        match.artifact.systemCharacteristics?.systemIds,
        match.uuid,
      ),
      controlImplementation: plan.controlImplementation,
      // inventoryItems is regenerated every run, same as system-characteristics/control-implementation
      // above; components/users are preserved (spread from the existing systemImplementation) since
      // those stay a manual, post-bootstrap editing step (ADR-0026, ADR-0031).
      systemImplementation: { ...match.artifact.systemImplementation, inventoryItems: plan.inventoryItems },
    });
    return 'updated';
  }
  // Global default creator (Settings page, ADR-0033) applies here — the one spot every
  // bootstrap-generated SSP (all three methodology variants) is actually constructed from a
  // blank artifact; re-running only ever hits the `update` branch above, which preserves
  // whatever creator a prior run (or a manual edit) already set.
  let blank = applyDefaultCreator(createBlankSsp(), settings.creator);
  if (settings.ssp.seedThisSystemComponent) blank = withThisSystemComponent(blank);
  const artifact: SystemSecurityPlan = {
    ...blank,
    metadata: { ...blank.metadata, title },
    systemCharacteristics: withSystemIds(plan.systemCharacteristics, blank.systemCharacteristics.systemIds, blank.uuid),
    controlImplementation: plan.controlImplementation,
    systemImplementation: { ...blank.systemImplementation, inventoryItems: plan.inventoryItems },
  };
  await repo.create({ uuid: blank.uuid, type: 'systemSecurityPlan', origin: 'user', artifact });
  return 'created';
}

export async function applyBootstrapPlans(plans: BootstrapSspPlan[]): Promise<ApplyResult> {
  const repo = ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan');
  const [existing, settings] = await Promise.all([repo.getAll(), loadUserSettings()]);

  const outcomes = await Promise.all(plans.map((plan) => applyOnePlan(repo, existing, plan, settings)));

  return {
    created: outcomes.filter((o) => o === 'created').length,
    updated: outcomes.filter((o) => o === 'updated').length,
  };
}
