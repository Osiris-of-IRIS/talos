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
 *  2. References (ADR-0067 §3, every model): each import must name a document that can be found.
 *  3. SSP param values (ADR-0051 §7) — a WARNING: a requirement- or by-component set-parameter
 *     whose param (resolved through the import profile and the workspace catalogs) has choices
 *     must use them, and only one for `how-many: one`. Silent when the profile or its catalogs are
 *     not in the workspace.
 *  4. Ids that occur twice, except in resolved catalogs (ADR-0088) — a WARNING, in `duplicateIds.ts`: it reads the export document itself.
 *
 * Pure: the caller (src/data/complianceCheck.ts) supplies the workspace documents. Pointers address
 * the export document (`buildExportDocument`), so the UI labels them like schema issues.
 * Decision IDs: ADR-0040, ADR-0019, ADR-0051, ADR-0067.
 */
import { CREATOR_ROLE_ID, creatorProblems, type CreatorProblemCode } from '@/models/creator';
import { OSCAL_WRAPPER_KEYS, type BackMatter, type Metadata, type OscalArtifact, type OscalArtifactType } from '@/models/oscalBase';
import type { Profile } from '@/models/profile';
import type { ImportProfile, SystemSecurityPlan } from '@/models/ssp';
import { REFERENCED_TYPES, referenceStates } from './artifactReferences';
import {
  candidateFromRecord,
  resolveReference,
  type ReferenceMatch,
  type ReferenceTier,
} from './referenceResolution';
import { getLibraryManifest, type LibraryManifestEntry } from './libraryManifest';
import type { StoredArtifact } from './db';
import type { Catalog } from '@/models/catalog';
import { paramChoiceProblem, type SetParameterList } from '@/models/sspParameters';
import { getParamName, getReadableId } from '@/models/readableId';
import { normalizeControlIdKey } from './catalogResolution';
import { resolveProfileEffectiveControls } from './profileImportResolution';

export type TalosRuleCode =
  | CreatorProblemCode
  | 'reference-empty'
  | 'reference-unresolved'
  | 'reference-library'
  | 'reference-ambiguous'
  | 'param-value-not-a-choice'
  | 'param-too-many-values'
  | 'uuid-duplicate'
  | 'id-duplicate';

export interface TalosRuleFinding {
  /** JSON pointer into the export document. */
  pointer: string;
  code: TalosRuleCode;
  params: Record<string, string>;
  /** `warning` = listed but not a compliance failure, never a gate block (creator, PO 2026-12-06). */
  severity: 'error' | 'warning';
}

export interface TalosRuleContext {
  /** The stored documents of `ruleContextTypes`; treated as none when absent. */
  documents?: readonly StoredArtifact[];
  /** Library path of the checked document, to resolve its relative links. */
  libraryPath?: string;
}

/** The workspace types the rules for a document of `type` look at. */
export function ruleContextTypes(type: OscalArtifactType): readonly OscalArtifactType[] {
  // A catalog that shares its document-id with a profile is that profile resolved (ADR-0088).
  if (type === 'catalog') return ['profile'];
  // The param-value rule resolves the baseline's controls (ADR-0051 §7).
  return type === 'systemSecurityPlan' ? [...REFERENCED_TYPES[type], 'catalog'] : REFERENCED_TYPES[type];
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
 * How an SSP's `import-profile` resolves, with the profile found (ADR-0067 §1): through the shared
 * reference resolver against the workspace profiles, then the BSI library index.
 *  - empty or blank href → `empty`;
 *  - exactly one workspace profile at the strongest tier → `workspace`; several → `ambiguous`;
 *  - only a library entry → `library`;
 *  - an absolute URI (the href or an rlink of the named resource) nothing matches → `external`;
 *  - everything else → `unresolved` (a dangling fragment, a resource that identifies nothing, a
 *    reference that only matches a catalog, a relative path that names nothing known).
 */
export function resolveSspImportProfile(
  importProfile: ImportProfile | undefined,
  backMatter: BackMatter | undefined,
  profiles: readonly StoredArtifact<Profile>[],
  baseLibraryPath?: string,
): SspImportProfileResolution {
  const href = importProfile?.href?.trim() ?? '';
  if (!href) return { status: 'empty' };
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
  const stored = <T>(type: OscalArtifactType) => (context.documents ?? []).filter((d) => d.type === type) as StoredArtifact<T>[];
  const profiles = stored<Profile>('profile');
  const catalogs = stored<Catalog>('catalog');
  const resolution = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, profiles, context.libraryPath);
  if (resolution.status !== 'workspace' || catalogs.length === 0) return [];
  const { controlsById } = resolveProfileEffectiveControls(resolution.profile.artifact, catalogs, profiles);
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
        params: { paramId: param ? getParamName(param) : sp.paramId, controlId: control ? getReadableId(control) : controlId },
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

/** Rule 2 (ADR-0067 §3): every reference names a document that can be found, in every model alike. */
function referenceFindings(
  type: OscalArtifactType,
  root: string,
  artifact: OscalArtifact,
  context: TalosRuleContext,
): TalosRuleFinding[] {
  const states = referenceStates(type, artifact, context.documents ?? [], getLibraryManifest().entries, context.libraryPath);
  return states.flatMap((s): TalosRuleFinding[] => {
    if (s.status === 'resolved' || s.status === 'external') return [];
    const { reference, name } = s;
    const harmless = reference.optional || s.status === 'library' || (s.status === 'ambiguous' && s.sameDocument);
    return [
      {
        pointer: `/${root}${reference.pointer}`,
        code: `reference-${s.status}`,
        params: {
          ...(s.status === 'empty' ? {} : { name }),
          ...(s.entry ? { title: s.entry.title } : {}),
          ...(s.count ? { count: String(s.count) } : {}),
        },
        severity: harmless ? 'warning' : 'error',
      },
    ];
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
  findings.push(...referenceFindings(type, root, artifact as OscalArtifact, context));
  if (type === 'systemSecurityPlan') findings.push(...sspParamFindings(root, artifact as Partial<SystemSecurityPlan>, context));
  return findings;
}
