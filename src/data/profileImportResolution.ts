/**
 * `imports[].href` resolution for profiles (ADR-0032 §2): a profile's import source is either a
 * workspace catalog or another workspace profile, back-matter-mediated exactly like
 * `control-implementation.source` (T-142/`catalogResolution.ts`) and `import-component-definition`
 * (T-102/`componentImportResolution.ts`) — same shared resolver (`referenceResolution.ts`, ADR-0054):
 * document-id, uuid, path, title; catalogs and profiles as candidates. A relative rlink (BSI's own
 * profiles) resolves against the importing profile's library path.
 */
import { applyProfileModify, type ControlTailoring, type ModifyDiagnostic } from '@/models/profileModify';
import type { BackMatter } from '@/models/oscalBase';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { Profile, ProfileImport } from '@/models/profile';
import type { StoredArtifact } from './db';
import {
  candidateFromRecord,
  resolveReference,
  resolvedWorkspaceValue,
  type ReferenceCandidate,
  type ReferenceResolution,
} from './referenceResolution';
import { isWithdrawn } from '@/models/controlDiff';
import { getLibraryManifest, type LibraryManifestEntry } from './libraryManifest';
import { indexCatalogControls, normalizeControlIdKey, uniqueCatalogControlEntries } from './catalogResolution';

export type ResolvedImportSource =
  | { type: 'catalog'; item: StoredArtifact<Catalog> }
  | { type: 'profile'; item: StoredArtifact<Profile> };

function importCandidates(
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): ReferenceCandidate<ResolvedImportSource>[] {
  return [
    ...catalogs.map((c) => candidateFromRecord(c, { type: 'catalog', item: c } as ResolvedImportSource)),
    ...profiles.map((p) => candidateFromRecord(p, { type: 'profile', item: p } as ResolvedImportSource)),
  ];
}

/** Library path of the stored record holding `profile` (the base for its relative rlinks). */
function libraryPathOfProfile(profile: Profile, profiles: StoredArtifact<Profile>[]): string | undefined {
  return profiles.find((p) => p.artifact === profile || p.artifact.uuid === profile.uuid)?.identity?.libraryPath;
}

/**
 * The full resolution of one import (ADR-0054): workspace match, BSI library match (offer to
 * adopt), ambiguous candidates, external URL or unresolved. `baseLibraryPath` is the importing
 * profile's library path, if it came from the library.
 */
export function resolveProfileImportReference(
  imp: ProfileImport,
  backMatter: BackMatter | undefined,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
  baseLibraryPath?: string,
): ReferenceResolution<ResolvedImportSource> {
  return resolveReference(
    { href: imp.href, backMatter, baseLibraryPath },
    { targetTypes: ['catalog', 'profile'], candidates: importCandidates(catalogs, profiles), library: getLibraryManifest().entries },
  );
}

/**
 * Resolve one import to the workspace catalog or profile it refers to, or `undefined` when
 * unresolved (dangling/external href, or a back-matter resource that identifies nothing in the
 * workspace).
 */
export function resolveProfileImportSource(
  imp: ProfileImport,
  backMatter: BackMatter | undefined,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
  baseLibraryPath?: string,
): ResolvedImportSource | undefined {
  if (!imp.href?.trim().startsWith('#')) return undefined; // OSCAL imports are back-matter fragments (ADR-0032 §2)
  return resolvedWorkspaceValue(resolveProfileImportReference(imp, backMatter, catalogs, profiles, baseLibraryPath));
}

/** BSI library catalogs that `profiles` import and the workspace does not have (each once): offered
 * for a one-click import (ADR-0063 §4). */
export function missingLibraryCatalogs(
  profiles: StoredArtifact<Profile>[],
  catalogs: StoredArtifact<Catalog>[],
): LibraryManifestEntry[] {
  const missing = new Map<string, LibraryManifestEntry>();
  for (const p of profiles) {
    for (const imp of p.artifact.imports ?? []) {
      const r = resolveProfileImportReference(imp, p.artifact.backMatter, catalogs, profiles, p.identity?.libraryPath);
      if (r.status === 'resolved' && r.match.kind === 'library' && r.match.type === 'catalog') missing.set(r.match.entry.path, r.match.entry);
    }
  }
  return [...missing.values()];
}

/**
 * True when adding an import of `targetUuid` into `importerUuid` would create a cycle (including a
 * plain self-import). Only profile→profile chains can cycle (a catalog has no `imports` of its
 * own), so this only ever resolves against the profile pool.
 */
export function wouldCreateProfileCycle(
  importerUuid: string,
  targetUuid: string,
  profiles: StoredArtifact<Profile>[],
): boolean {
  if (importerUuid === targetUuid) return true;
  const byUuid = new Map(profiles.map((p) => [p.uuid, p]));
  const visited = new Set<string>();

  function reaches(fromUuid: string): boolean {
    if (fromUuid === importerUuid) return true;
    if (visited.has(fromUuid)) return false;
    visited.add(fromUuid);
    const from = byUuid.get(fromUuid);
    const imports = from?.artifact.imports ?? [];
    return imports.some((imp) => {
      const resolved = resolveProfileImportSource(imp, from!.artifact.backMatter, [], profiles, from!.identity?.libraryPath);
      return resolved?.type === 'profile' && reaches(resolved.item.uuid);
    });
  }

  return reaches(targetUuid);
}

/**
 * Every import href that doesn't resolve against the workspace (dangling/external) — never
 * silently dropped; the caller records these in the `unresolvedReferences` store (same convention
 * as ADR-0014) so a later resolve pass can find and fix them.
 */
export function unresolvedProfileImportHrefs(
  imports: ProfileImport[] | undefined,
  backMatter: BackMatter | undefined,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
  baseLibraryPath?: string,
): string[] {
  return (imports ?? [])
    .filter((imp) => !resolveProfileImportSource(imp, backMatter, catalogs, profiles, baseLibraryPath))
    .map((imp) => imp.href);
}

/** The stored profile and every catalog and profile it builds on, through all levels (cycle-safe). */
export function profileSourceRecords(
  profile: StoredArtifact<Profile>,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): StoredArtifact<Catalog | Profile>[] {
  const found = new Map<string, StoredArtifact<Catalog | Profile>>();
  const walk = (p: StoredArtifact<Profile>) => {
    if (found.has(p.uuid)) return;
    found.set(p.uuid, p);
    for (const imp of p.artifact.imports ?? []) {
      const source = resolveProfileImportSource(imp, p.artifact.backMatter, catalogs, profiles, p.identity?.libraryPath);
      if (source?.type === 'profile') walk(source.item);
      else if (source) found.set(source.item.uuid, source.item);
    }
  };
  walk(profile);
  return [...found.values()];
}

export interface ProfileControlsResolution {
  /** This profile's own effective control set, `id -> Control`, recursively resolved through
   * profile-of-profile imports (T-206) down to catalog sources — the same shape a checklist/
   * target-object picker expects from a catalog (`indexCatalogControls`): an `includeAll` import
   * copies its resolved source's map wholesale, so it stays dual-keyed (literal id + `_{uuid}`
   * alt-identifier, ADR-0021) exactly like that source was; callers that want "the set of
   * controls" must go through `uniqueCatalogControlEntries`, same as a plain catalog map. */
  controlsById: Map<string, Control>;
  /** True when some import along the chain couldn't be fully resolved — a dangling/external href,
   * or an already-stored profile-of-profile cycle broke the walk (`visited`-guarded; this can
   * happen even without an add-time cycle check catching it, e.g. imported data). Whatever *did*
   * resolve is still returned, never discarded. */
  hasUnresolved: boolean;
}

/** The effective set *with* this profile's own `modify` applied (ADR-0050): `controlsById` is the
 * tailored set; `untailoredControlsById` the selection before this profile's own modify (imported
 * profiles are already tailored); `diagnostics`/`tailoring` describe this profile's own modify. */
export interface ProfileEffectiveResolution extends ProfileControlsResolution {
  untailoredControlsById: Map<string, Control>;
  diagnostics: ModifyDiagnostic[];
  tailoring: Map<Control, ControlTailoring>;
}

export interface ProfileImportControlsResolution extends ProfileControlsResolution {
  /** Every control the import's *source* resolves to, before this import's own excludes are
   * applied — needed to look up an excluded control's own display info (the profile detail page,
   * T-513, shows what an import explicitly excludes, not just what makes it through). */
  sourceControlsById: Map<string, Control>;
}

/**
 * One import's own contribution to a profile's effective control set (ADR-0032 §5/§7, T-206):
 * a catalog-sourced import contributes its own `indexCatalogControls` map directly; a
 * profile-sourced import recursively resolves *that* profile's own effective set first, via
 * `resolveProfileEffectiveControls` — tailored by that profile's modify (ADR-0050). Which controls
 * make it through depends only on this one import's own `includeAll`/`includeControls`/
 * `excludeControls`. `visited` guards recursive
 * profile-of-profile resolution against a cycle in already-stored data (see
 * `resolveProfileEffectiveControls`'s doc comment).
 */
export function resolveProfileImportControls(
  imp: ProfileImport,
  profile: Profile,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
  visited: Set<string> = new Set(),
): ProfileImportControlsResolution {
  const excluded = new Set(imp.excludeControls?.[0]?.withIds ?? []);
  const resolved = resolveProfileImportSource(
    imp,
    profile.backMatter,
    catalogs,
    profiles,
    libraryPathOfProfile(profile, profiles),
  );
  let sourceControlsById: Map<string, Control>;
  let hasUnresolved = false;

  if (resolved?.type === 'catalog') {
    sourceControlsById = indexCatalogControls(resolved.item.artifact);
  } else if (resolved?.type === 'profile') {
    const nested = resolveProfileEffectiveControls(resolved.item.artifact, catalogs, profiles, visited);
    sourceControlsById = nested.controlsById;
    hasUnresolved = nested.hasUnresolved;
  } else {
    return { sourceControlsById: new Map(), controlsById: new Map(), hasUnresolved: true };
  }

  const controlsById = new Map<string, Control>();
  if (imp.includeAll) {
    for (const [id, control] of sourceControlsById) {
      if (!excluded.has(id)) controlsById.set(id, control);
    }
  } else {
    for (const id of imp.includeControls?.[0]?.withIds ?? []) {
      if (excluded.has(id)) continue;
      const control = sourceControlsById.get(id);
      if (control) controlsById.set(id, control);
    }
  }

  return { sourceControlsById, controlsById, hasUnresolved };
}

/**
 * A profile's own effective control set (ADR-0032 §5/§7, T-206) — every import's own contribution
 * (`resolveProfileImportControls`) merged together, then tailored by the profile's own `modify`
 * (`applyProfileModify`, ADR-0050). `visited` (the chain of profile uuids walked
 * so far) guards against a cycle in already-stored data — not just at add-time
 * (`wouldCreateProfileCycle`, used when a *new* import is picked in the editor); a cycle here just
 * stops the walk and flags `hasUnresolved`, never loops forever.
 */
export function resolveProfileEffectiveControls(
  profile: Profile,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
  visited: Set<string> = new Set(),
): ProfileEffectiveResolution {
  if (visited.has(profile.uuid)) {
    return { controlsById: new Map(), untailoredControlsById: new Map(), hasUnresolved: true, diagnostics: [], tailoring: new Map() };
  }
  const nextVisited = new Set(visited).add(profile.uuid);

  const controlsById = new Map<string, Control>();
  let hasUnresolved = false;

  for (const imp of profile.imports) {
    const importResolution = resolveProfileImportControls(imp, profile, catalogs, profiles, nextVisited);
    if (importResolution.hasUnresolved) hasUnresolved = true;
    for (const [id, control] of importResolution.controlsById) controlsById.set(id, control);
  }

  const tailored = applyProfileModify(controlsById, profile.modify);
  return {
    controlsById: tailored.controlsById,
    untailoredControlsById: controlsById,
    hasUnresolved,
    diagnostics: tailored.diagnostics,
    tailoring: tailored.tailoring,
  };
}

/**
 * Where each control of a profile's effective set comes from (ADR-0057, assessment scope): `direct`
 * when an import of the profile itself names a catalog that supplies it, `nested` when it only
 * arrives through an imported profile. A control supplied both ways is `direct`. Keys are the
 * normalized control ids of the effective set (`normalizeControlIdKey`).
 */
export function resolveProfileControlOrigins(
  profile: Profile,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): Map<string, 'direct' | 'nested'> {
  const origins = new Map<string, 'direct' | 'nested'>();
  for (const imp of profile.imports) {
    const source = resolveProfileImportSource(imp, profile.backMatter, catalogs, profiles, libraryPathOfProfile(profile, profiles));
    if (!source) continue;
    const origin = source.type === 'catalog' ? 'direct' : 'nested';
    const { controlsById } = resolveProfileImportControls(imp, profile, catalogs, profiles, new Set([profile.uuid]));
    for (const [id, control] of uniqueCatalogControlEntries(controlsById)) {
      for (const key of [normalizeControlIdKey(id), normalizeControlIdKey(control.id)]) {
        if (origins.get(key) !== 'direct') origins.set(key, origin);
      }
    }
  }
  return origins;
}

export interface ProfileControlResolution {
  /** Deduped effective control-id set, across every import, minus each import's own excludes. */
  controlIds: string[];
  /** Those of `controlIds` their publisher has withdrawn: not for new requirements (ADR-0055). */
  withdrawnIds: string[];
  /** True when some import (at this profile or a nested one, T-206) couldn't be fully resolved —
   * a dangling/external href, or a profile-of-profile cycle. */
  hasUnresolvedAll: boolean;
}

/**
 * A profile's effective, deduped control-id set (ADR-0032 §7) — used by the SSP `import-profile`
 * picker and the Single-System bootstrap variant (ADR-0026 §9) to offer/generate every resolved
 * control. Thin wrapper over `resolveProfileEffectiveControls`, deduped via
 * `uniqueCatalogControlEntries` the same way a catalog-sourced control list already was.
 */
export function resolveProfileControlIds(
  profile: Profile,
  catalogs: StoredArtifact<Catalog>[],
  profiles: StoredArtifact<Profile>[],
): ProfileControlResolution {
  const { controlsById, hasUnresolved } = resolveProfileEffectiveControls(profile, catalogs, profiles);
  const entries = uniqueCatalogControlEntries(controlsById);
  return {
    controlIds: entries.map(([id]) => id),
    withdrawnIds: entries.filter(([, control]) => isWithdrawn(control)).map(([id]) => id),
    hasUnresolvedAll: hasUnresolved,
  };
}
