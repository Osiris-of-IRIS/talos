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
 *  3. SSP param values (ADR-0051 §7) — a WARNING: a requirement- or by-component set-parameter
 *     whose param (resolved through the import profile and the workspace catalogs) has choices
 *     must use them, and only one for `how-many: one`. Silent when the profile or its catalogs are
 *     not in the workspace.
 *
 * Pure: the caller (src/data/complianceCheck.ts) supplies the workspace profiles. Pointers address
 * the export document (`buildExportDocument`), so the UI labels them like schema issues.
 * Decision IDs: ADR-0040, ADR-0019, ADR-0051.
 */
import { CREATOR_ROLE_ID, creatorProblems, type CreatorProblemCode } from '@/models/creator';
import { OSCAL_WRAPPER_KEYS, type BackMatter, type Metadata, type OscalArtifactType } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import type { ImportProfile, SystemSecurityPlan } from '@/models/ssp';
import {
  ABSOLUTE_URI,
  candidateFromRecord,
  resolveReference,
  type ReferenceMatch,
  type ReferenceTier,
} from './referenceResolution';
import { getLibraryManifest, type LibraryManifestEntry } from './libraryManifest';
import type { StoredArtifact } from './db';
import type { Catalog } from '@/models/catalog';
import { paramChoiceProblem, type SetParameterList } from '@/models/sspParameters';
import { getReadableId } from '@/models/readableId';
import { normalizeControlIdKey } from './catalogResolution';
import { resolveProfileEffectiveControls } from './profileImportResolution';

export type TalosRuleCode =
  | CreatorProblemCode
  | 'import-profile-empty'
  | 'import-profile-unresolved'
  | 'import-profile-library'
  | 'import-profile-ambiguous'
  | 'param-value-not-a-choice'
  | 'param-too-many-values';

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
  /** Workspace catalogs — needed for SSPs (param-value rule, ADR-0051 §7); none when absent. */
  catalogs?: readonly StoredArtifact<Catalog>[];
}

/** Which models a rule needs workspace context for (lets the caller skip the IndexedDB read). */
export function needsProfiles(type: OscalArtifactType): boolean {
  return type === 'systemSecurityPlan';
}

export type SspImportProfileResolution =
  | { status: 'empty' }
  /** A profile stored in this workspace (ADR-0054 tiers: document-id, uuid, path, title). */
  | { status: 'workspace'; profile: StoredArtifact<Profile> }
  /** Only the BSI library knows it: offer to adopt; a warning, not a failure (ADR-0054 §5). */
  | { status: 'library'; entry: LibraryManifestEntry }
  /** Several stored profiles match equally: the user chooses (ADR-0054 §1, PO Q3). */
  | { status: 'ambiguous'; tier: ReferenceTier; candidates: ReferenceMatch<StoredArtifact<Profile>>[] }
  /** An absolute URI nothing matches: recorded, not fetched (ADR-0040 §1a). */
  | { status: 'external'; uri: string }
  | { status: 'unresolved' };

/**
 * How an SSP's `import-profile` resolves (ADR-0040 §1a, refined by ADR-0054): through the shared
 * reference resolver against the workspace profiles, then the BSI library index.
 *  - empty or blank href → `empty`;
 *  - exactly one workspace profile at the strongest tier → `workspace`; several → `ambiguous`;
 *  - only a library entry → `library`;
 *  - an absolute URI (the href or an rlink of the named resource) nothing matches → `external`;
 *  - everything else → `unresolved` (a dangling fragment, a resource that identifies nothing, a
 *    reference that only matches a catalog, a relative path that names nothing known).
 * `workspace` and `external` satisfy the import-profile rule; `library` and an `ambiguous` match by
 * document-id or uuid (versions of one document) are warnings; ambiguity by path or title, `empty`
 * and `unresolved` are errors (ADR-0054 §5, PO 2026-12-14).
 */
export function resolveSspImportProfile(
  importProfile: ImportProfile | undefined,
  backMatter: BackMatter | undefined,
  profiles: readonly StoredArtifact<Profile>[],
  baseLibraryPath?: string,
): SspImportProfileResolution {
  const href = importProfile?.href?.trim() ?? '';
  if (!href) return { status: 'empty' };
  if (!href.startsWith('#') && !ABSOLUTE_URI.test(href)) {
    // A relative path: resolvable only through the library (a TALOS document has no base location).
    if (!baseLibraryPath) return { status: 'unresolved' };
  }
  const r = resolveReference(
    { href, backMatter, baseLibraryPath },
    {
      targetTypes: ['profile'],
      candidates: profiles.map((p) => candidateFromRecord(p)),
      library: getLibraryManifest().entries,
    },
  );
  switch (r.status) {
    case 'resolved':
      return r.match.kind === 'workspace' ? { status: 'workspace', profile: r.match.value } : { status: 'library', entry: r.match.entry };
    case 'ambiguous':
      return { status: 'ambiguous', tier: r.tier, candidates: r.candidates };
    case 'external':
      return { status: 'external', uri: r.url };
    default:
      return { status: r.reason === 'empty' ? 'empty' : 'unresolved' };
  }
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

/** Rule 3 (ADR-0051 §7): set-parameter values outside the param's choices. */
function sspParamFindings(root: string, ssp: Partial<SystemSecurityPlan>, context: TalosRuleContext): TalosRuleFinding[] {
  const profiles = context.profiles ?? [];
  const resolution = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, profiles);
  if (resolution.status !== 'workspace' || !context.catalogs?.length) return [];
  const { controlsById } = resolveProfileEffectiveControls(resolution.profile.artifact, [...context.catalogs], [...profiles]);
  const findings: TalosRuleFinding[] = [];
  const check = (controlId: string, list: SetParameterList | undefined, base: string) => {
    const control = controlsById.get(normalizeControlIdKey(controlId));
    const params = new Map((control?.params ?? []).map((p) => [p.id, p]));
    (list ?? []).forEach((sp, k) => {
      const param = params.get(sp.paramId);
      const problem = param ? paramChoiceProblem(param, sp.values ?? []) : undefined;
      if (!problem) return;
      findings.push({
        pointer: `${base}/set-parameters/${k}/values`,
        code: problem === 'not-a-choice' ? 'param-value-not-a-choice' : 'param-too-many-values',
        params: { paramId: sp.paramId, controlId: control ? getReadableId(control) : controlId },
        severity: 'warning',
      });
    });
  };
  (ssp.controlImplementation?.implementedRequirements ?? []).forEach((ir, i) => {
    const base = `/${root}/control-implementation/implemented-requirements/${i}`;
    check(ir.controlId, ir.setParameters, base);
    (ir.byComponents ?? []).forEach((bc, j) => check(ir.controlId, bc.setParameters, `${base}/by-components/${j}`));
  });
  return findings;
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
    // ADR-0054 §5 (PO 2026-12-14): a library-only baseline names a published document anyone can
    // resolve, and same-document ambiguity (document-id/uuid) only leaves the version open — both are
    // warnings. Ambiguity by path or title may mean different documents: an error.
    const href = ssp.importProfile?.href?.trim() ?? '';
    if (resolution.status === 'library') {
      findings.push({ pointer, code: 'import-profile-library', params: { href, title: resolution.entry.title }, severity: 'warning' });
    }
    if (resolution.status === 'ambiguous') {
      const sameDocument = resolution.tier === 'document-id' || resolution.tier === 'uuid';
      findings.push({
        pointer,
        code: 'import-profile-ambiguous',
        params: { href, count: String(resolution.candidates.length) },
        severity: sameDocument ? 'warning' : 'error',
      });
    }
    if (resolution.status === 'unresolved') {
      findings.push({
        pointer,
        code: 'import-profile-unresolved',
        params: { href: ssp.importProfile!.href.trim() },
        severity: 'error',
      });
    }
    findings.push(...sspParamFindings(root, ssp, context));
  }
  return findings;
}
