/**
 * Every reference an OSCAL document makes to another one, and which of them are open (ADR-0067 §2).
 * `referencesOf` is the one list of where each type keeps its references; `openReferencesOf` runs them
 * through the shared resolver; the compliance rule (ADR-0067 §3) reads the same states.
 * Open references are derived, never stored, so they cannot go stale. Pure.
 * Decision IDs: ADR-0067.
 */
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { AssessmentResults } from '@/models/assessmentResults';
import type { ComponentDefinition } from '@/models/componentDefinition';
import { mappingsOf, type MappingCollection } from '@/models/mappingCollection';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { StoredArtifact } from './db';
import type { LibraryManifestEntry } from './libraryManifest';
import { mappedTypes } from './mappingResolution';
import {
  candidateFromRecord,
  isCertainTier,
  libraryDocumentIds,
  resolveReference,
  type ReferenceCandidate,
  type ReferenceMatch,
} from './referenceResolution';

export type ReferenceKind =
  | 'profile-import'
  | 'component-import'
  | 'control-source'
  | 'ssp-baseline'
  | 'plan-ssp'
  | 'results-plan'
  | 'poam-ssp'
  | 'poam-results'
  | 'mapping-source'
  | 'mapping-target';

export interface ArtifactReference {
  kind: ReferenceKind;
  href: string;
  /** Where the (first) reference stands: JSON pointer below the document's wrapper key. */
  pointer: string;
  targetTypes: readonly OscalArtifactType[];
  /** A path, file name or title match is only a suggestion (ADR-0064 §5). */
  needsId?: boolean;
  /** Nothing is built on it (a link TALOS writes, a mapping's catalogs): an open one is never an error (ADR-0067 §3). */
  optional?: boolean;
  /** Point every use of this reference in `artifact` (a copy of the document) to `href`. */
  set: (artifact: OscalArtifact, href: string) => void;
}

/** A source the shared resolver should treat as a back-matter reference: a bare uuid (T-142's
 * older form) is read as `#uuid`, so binding creates a resource instead of keeping it as a link. */
export function sourceAsReference(source: string): string {
  const s = source.trim();
  if (!s) return '';
  return s.startsWith('#') || s.includes('/') || s.includes(':') || /\.json$/i.test(s) ? s : `#${s}`;
}

const controlImplementationsOf = (cd: ComponentDefinition) =>
  (['components', 'capabilities'] as const).flatMap((list) =>
    (cd[list] ?? []).flatMap((c, i) =>
      (c.controlImplementations ?? []).map((ci, j) => ({ ci, pointer: `/${list}/${i}/control-implementations/${j}/source` })),
    ),
  );

export function referencesOf(type: OscalArtifactType, artifact: OscalArtifact): ArtifactReference[] {
  switch (type) {
    case 'profile':
      return ((artifact as Profile).imports ?? []).map((imp, i) => ({
        kind: 'profile-import',
        href: imp.href,
        pointer: `/imports/${i}/href`,
        targetTypes: ['catalog', 'profile'],
        set: (a, href) => void ((a as Profile).imports[i]!.href = href),
      }));
    case 'componentDefinition': {
      const cd = artifact as ComponentDefinition;
      const imports = (cd.importComponentDefinitions ?? []).map((imp, i): ArtifactReference => ({
        kind: 'component-import',
        href: imp.href,
        pointer: `/import-component-definitions/${i}/href`,
        targetTypes: ['componentDefinition'],
        set: (a, href) => void ((a as ComponentDefinition).importComponentDefinitions![i]!.href = href),
      }));
      // Several implementations may name one source: one reference, at its first use.
      const firstUse = new Map<string, string>();
      for (const { ci, pointer } of controlImplementationsOf(cd)) if (!firstUse.has(ci.source)) firstUse.set(ci.source, pointer);
      const sources = [...firstUse].map(([source, pointer]): ArtifactReference => ({
        kind: 'control-source',
        href: sourceAsReference(source),
        pointer,
        targetTypes: ['catalog', 'profile'],
        set: (a, href) => {
          for (const { ci } of controlImplementationsOf(a as ComponentDefinition)) if (ci.source === source) ci.source = href;
        },
      }));
      return [...imports, ...sources];
    }
    case 'systemSecurityPlan':
      return [
        {
          kind: 'ssp-baseline',
          href: (artifact as SystemSecurityPlan).importProfile?.href ?? '',
          pointer: '/import-profile/href',
          targetTypes: ['profile'],
          set: (a, href) => void ((a as SystemSecurityPlan).importProfile = { ...(a as SystemSecurityPlan).importProfile, href }),
        },
      ];
    case 'assessmentPlan':
      return [
        {
          kind: 'plan-ssp',
          href: (artifact as AssessmentPlan).importSsp?.href ?? '',
          pointer: '/import-ssp/href',
          targetTypes: ['systemSecurityPlan'],
          set: (a, href) => void ((a as AssessmentPlan).importSsp = { ...(a as AssessmentPlan).importSsp, href }),
        },
      ];
    case 'assessmentResults':
      return [
        {
          kind: 'results-plan',
          href: (artifact as AssessmentResults).importAp?.href ?? '',
          pointer: '/import-ap/href',
          targetTypes: ['assessmentPlan'],
          needsId: true,
          set: (a, href) => void ((a as AssessmentResults).importAp = { ...(a as AssessmentResults).importAp, href }),
        },
      ];
    case 'planOfActionAndMilestones': {
      const poam = artifact as PlanOfActionAndMilestones;
      const refs: ArtifactReference[] = [];
      if (poam.importSsp) {
        refs.push({
          kind: 'poam-ssp',
          href: poam.importSsp.href,
          pointer: '/import-ssp/href',
          targetTypes: ['systemSecurityPlan'],
          set: (a, href) => void ((a as PlanOfActionAndMilestones).importSsp!.href = href),
        });
      }
      const sourceIndex = (poam.metadata.links ?? []).findIndex((l) => l.rel === 'source');
      if (sourceIndex >= 0) {
        refs.push({
          kind: 'poam-results',
          href: poam.metadata.links![sourceIndex]!.href,
          pointer: `/metadata/links/${sourceIndex}/href`,
          optional: true,
          targetTypes: ['assessmentResults'],
          needsId: true,
          set: (a, href) => void (a.metadata.links![sourceIndex]!.href = href),
        });
      }
      return refs;
    }
    case 'mappingCollection': {
      // Several mappings may name one catalog: one reference per side, at its first use.
      const seen = new Set<string>();
      const list = Array.isArray((artifact as MappingCollection).mappings);
      return mappingsOf(artifact as MappingCollection).flatMap((m, i) =>
        (['source', 'target'] as const).flatMap((side): ArtifactReference[] => {
          const resource = m[`${side}Resource`];
          const href = resource?.href ?? '';
          if (seen.has(`${side} ${href}`)) return [];
          seen.add(`${side} ${href}`);
          return [
            {
              kind: `mapping-${side}`,
              href,
              pointer: `/mappings${list ? `/${i}` : ''}/${side}-resource/href`,
              targetTypes: mappedTypes(resource),
              optional: true,
              set: (a, next) => {
                for (const other of mappingsOf(a as MappingCollection)) {
                  const named = other[`${side}Resource`];
                  if (named?.href === href) named.href = next;
                }
              },
            },
          ];
        }),
      );
    }
    default:
      return [];
  }
}

/** What the workspace and the BSI library say about one reference. */
export interface ReferenceState {
  reference: ArtifactReference;
  /** `library`: only the BSI library has it. `ambiguous`: several documents match; `sameDocument` when
   * they are versions or forms of one document. `external`: an absolute URL nothing matches. */
  status: 'resolved' | 'external' | 'library' | 'ambiguous' | 'empty' | 'unresolved';
  /** What the reference itself says it names: its resource's title or link, else the href. */
  name: string;
  /** The title to show: the library document's for `library`, else `name`. */
  title: string;
  /** The library document, for `library`. */
  entry?: LibraryManifestEntry;
  count?: number;
  sameDocument?: boolean;
}

type Candidate = ReferenceCandidate<StoredArtifact>;

/** BSI's profile and its resolved catalog share a document-id, as do two versions of one document. */
function shareDocumentId(matches: readonly ReferenceMatch<StoredArtifact>[]): boolean {
  const ids = matches.map((m) => (m.kind === 'workspace' ? candidateFromRecord(m.value).documentIds : libraryDocumentIds(m.entry)));
  return ids[0]!.some((id) => ids.every((other) => other.includes(id)));
}

function stateOf(
  reference: ArtifactReference,
  artifact: OscalArtifact,
  candidates: readonly Candidate[],
  library: readonly LibraryManifestEntry[],
  baseLibraryPath?: string,
): ReferenceState {
  const r = resolveReference(
    { href: reference.href, backMatter: artifact.backMatter, baseLibraryPath },
    { targetTypes: reference.targetTypes, candidates, library },
  );
  const resource = artifact.backMatter?.resources?.find((x) => `#${x.uuid}` === reference.href);
  const name = resource?.title ?? resource?.rlinks?.[0]?.href ?? reference.href;
  const base = { reference, name, title: name };
  switch (r.status) {
    case 'external':
      return { ...base, status: 'external' };
    case 'unresolved':
      return { ...base, status: r.reason === 'empty' ? 'empty' : 'unresolved' };
    case 'ambiguous':
      return {
        ...base,
        status: 'ambiguous',
        count: r.candidates.length,
        sameDocument: isCertainTier(r.tier) || shareDocumentId(r.candidates),
      };
    case 'resolved':
      if (r.match.kind === 'library') return { ...base, status: 'library', title: r.match.entry.title, entry: r.match.entry };
      return { ...base, status: reference.needsId && !isCertainTier(r.match.tier) ? 'unresolved' : 'resolved' };
  }
}

/** Every reference of a document with its state; `pool`: every workspace document they may name. */
export function referenceStates(
  type: OscalArtifactType,
  artifact: OscalArtifact,
  pool: readonly StoredArtifact[],
  library: readonly LibraryManifestEntry[],
  baseLibraryPath?: string,
): ReferenceState[] {
  const references = referencesOf(type, artifact);
  if (references.length === 0) return [];
  const candidates = pool.map((r) => candidateFromRecord(r));
  return references.map((reference) => stateOf(reference, artifact, candidates, library, baseLibraryPath));
}

export type OpenReference = ReferenceState & { status: Exclude<ReferenceState['status'], 'resolved' | 'external'> };

/** The references of `record` the user can still settle. */
export function openReferencesOf(
  record: StoredArtifact<OscalArtifact>,
  pool: readonly StoredArtifact[],
  library: readonly LibraryManifestEntry[],
): OpenReference[] {
  return referenceStates(record.type, record.artifact, pool, library, record.identity?.libraryPath).filter(
    (s): s is OpenReference => s.status !== 'resolved' && s.status !== 'external',
  );
}

/** The types the references of a document of `type` may name. */
export const REFERENCED_TYPES: Record<OscalArtifactType, readonly OscalArtifactType[]> = {
  catalog: [],
  profile: ['catalog', 'profile'],
  componentDefinition: ['componentDefinition', 'catalog', 'profile'],
  systemSecurityPlan: ['profile'],
  assessmentPlan: ['systemSecurityPlan'],
  assessmentResults: ['assessmentPlan'],
  planOfActionAndMilestones: ['systemSecurityPlan', 'assessmentResults'],
  mappingCollection: ['catalog', 'profile'],
};
