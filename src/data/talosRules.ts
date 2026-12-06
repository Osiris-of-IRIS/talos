/**
 * TALOS rules on top of the OSCAL JSON schema (product-owner decisions of 2026-12-05 and
 * 2026-12-06, ADR-0040 §1a): checks the schema cannot express. An `error` finding makes the
 * artifact non-compliant exactly like a schema issue — it is listed in the issue list and the draft
 * dialog, and the compliance gate refuses the artifact as a workflow input — but it never blocks a
 * (draft) download. A `warning` finding is only listed (issue lists, export warning).
 *
 *  1. Creator (ADR-0019, every model) — a WARNING (PO 2026-12-06): a `creator` responsible-party
 *     whose party has a name and an email address. Never makes an artifact non-compliant and never
 *     blocks it as a workflow input (any model, incl. catalogs and BSI content). Codes:
 *     src/models/creator.ts.
 *  2. SSP import-profile (SSPs only): `import-profile.href` must be non-empty and resolve — see
 *     `resolveSspImportProfile` for exactly what "resolves" means today.
 *
 * Pure: the caller (src/data/complianceCheck.ts) supplies the workspace profiles. Pointers address
 * the export document (`buildExportDocument`), so the UI labels them like schema issues.
 * Decision IDs: ADR-0040, ADR-0019.
 */
import { CREATOR_ROLE_ID, creatorProblems, type CreatorProblemCode } from '@/models/creator';
import { OSCAL_WRAPPER_KEYS, type BackMatter, type Metadata, type OscalArtifactType } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import type { ImportProfile, SystemSecurityPlan } from '@/models/ssp';
import { refOf, resolveBackMatterReference, type ReferencePool } from './backMatterReferenceResolution';
import type { StoredArtifact } from './db';

export type TalosRuleCode = CreatorProblemCode | 'import-profile-empty' | 'import-profile-unresolved';

export interface TalosRuleFinding {
  /** JSON pointer into the export document. */
  pointer: string;
  code: TalosRuleCode;
  params: Record<string, string>;
  /** `warning` = listed but not a compliance failure, never a gate block (creator, PO 2026-12-06). */
  severity: 'error' | 'warning';
}

export interface TalosRuleContext {
  /** Workspace profiles — needed for SSPs (import-profile rule); treated as none when absent. */
  profiles?: readonly StoredArtifact<Profile>[];
}

/** Which models a rule needs workspace context for (lets the caller skip the IndexedDB read). */
export function needsProfiles(type: OscalArtifactType): boolean {
  return type === 'systemSecurityPlan';
}

export type SspImportProfileResolution =
  | { status: 'empty' }
  /** A profile stored in this workspace (back-matter tiers of ADR-0032, or a legacy direct uuid). */
  | { status: 'workspace'; profile: StoredArtifact<Profile> }
  /** An absolute URI (the href itself or an rlink of the named resource): recorded, not fetched (#8). */
  | { status: 'external'; uri: string }
  | { status: 'unresolved' };

/** `scheme:` prefix (RFC 3986) — an absolute URI, as opposed to a fragment or relative path. */
const ABSOLUTE_URI = /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/;

function profilePool(profiles: readonly StoredArtifact<Profile>[]): ReferencePool<StoredArtifact<Profile>> {
  return {
    findByUuid: (uuid) => profiles.find((p) => p.uuid === uuid),
    findByTitle: (title) => profiles.find((p) => p.artifact.metadata?.title === title),
  };
}

/**
 * How an SSP's `import-profile` resolves **today** (PO decision 2026-12-05, ADR-0040 §1a). In order:
 *  - empty or blank href → `empty`;
 *  - `#<ref>` that resolves to a profile stored in the workspace — via the back-matter resource it
 *    names (document-id, resource uuid, resource title; ADR-0032) or, without such a resource, as a
 *    profile uuid (legacy direct reference) → `workspace`;
 *  - `#<ref>` naming a back-matter resource that has an rlink with an absolute URI → `external`;
 *  - an href that is itself an absolute URI (`https://…`, `urn:…`) → `external`;
 *  - everything else → `unresolved`: a fragment naming neither a resource nor a stored profile, a
 *    resource that identifies no stored profile and has no absolute rlink (only relative ones, or
 *    none), a reference that only matches a catalog, a relative path (TALOS documents have no base
 *    location to resolve it against).
 * `external` references are accepted without fetching or verifying them; portable references
 * (rlinks + document-ids resolving outside TALOS, backlog #8) will refine this.
 */
export function resolveSspImportProfile(
  importProfile: ImportProfile | undefined,
  backMatter: BackMatter | undefined,
  profiles: readonly StoredArtifact<Profile>[],
): SspImportProfileResolution {
  const href = importProfile?.href?.trim() ?? '';
  if (!href) return { status: 'empty' };
  if (href.startsWith('#')) {
    const profile = resolveBackMatterReference(refOf(href), backMatter, [profilePool(profiles)]);
    if (profile) return { status: 'workspace', profile };
    const resource = backMatter?.resources?.find((r) => r.uuid === href.slice(1));
    const uri = resource?.rlinks?.map((l) => l.href?.trim() ?? '').find((h) => ABSOLUTE_URI.test(h));
    return uri ? { status: 'external', uri } : { status: 'unresolved' };
  }
  return ABSOLUTE_URI.test(href) ? { status: 'external', uri: href } : { status: 'unresolved' };
}

function creatorFindings(root: string, metadata: Metadata | undefined): TalosRuleFinding[] {
  const md: Metadata = metadata ?? { title: '', version: '', oscalVersion: '' };
  const rpIndex = (md.responsibleParties ?? []).findIndex((r) => r.roleId === CREATOR_ROLE_ID);
  const parties = md.parties ?? [];
  return creatorProblems(md).map((p) => {
    let pointer = `/${root}/metadata/responsible-parties`;
    if (p.code === 'creator-no-party') pointer += `/${rpIndex}/party-uuids`;
    else if (p.code === 'creator-party-undefined') {
      const j = md.responsibleParties![rpIndex]!.partyUuids.indexOf(p.partyUuid!);
      pointer += `/${rpIndex}/party-uuids/${j}`;
    } else if (p.code === 'creator-party-no-name' || p.code === 'creator-party-no-email') {
      const i = parties.findIndex((party) => party.uuid === p.partyUuid);
      pointer = `/${root}/metadata/parties/${i}/${p.code === 'creator-party-no-name' ? 'name' : 'email-addresses'}`;
    }
    return { pointer, code: p.code, params: p.params, severity: 'warning' as const };
  });
}

/** Every TALOS-rule finding for an artifact of `type` (empty ⇒ the rules are satisfied). */
export function talosRuleFindings(
  type: OscalArtifactType,
  artifact: unknown,
  context: TalosRuleContext,
): TalosRuleFinding[] {
  const root = OSCAL_WRAPPER_KEYS[type];
  const a = (artifact ?? {}) as { metadata?: Metadata };
  const findings = creatorFindings(root, a.metadata);
  if (type === 'systemSecurityPlan') {
    const ssp = artifact as Partial<SystemSecurityPlan>;
    const resolution = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, context.profiles ?? []);
    const pointer = `/${root}/import-profile/href`;
    if (resolution.status === 'empty') findings.push({ pointer, code: 'import-profile-empty', params: {}, severity: 'error' });
    if (resolution.status === 'unresolved') {
      findings.push({
        pointer,
        code: 'import-profile-unresolved',
        params: { href: ssp.importProfile!.href.trim() },
        severity: 'error',
      });
    }
  }
  return findings;
}
