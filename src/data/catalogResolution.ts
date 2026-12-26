/**
 * Catalog control resolution: index catalog controls by id and resolve `control-id → Control`
 * across the workspace's cached catalogs. Decision IDs: ADR-0005, ADR-0008, ADR-0016, ADR-0021.
 *
 * MVP resolves a control-id against all available catalogs (BSI control ids are globally
 * distinctive, e.g. ASST.1.1.2). Source-scoped and profile→catalog resolution are refined in the
 * scoping task (T-140).
 *
 * Alt-identifier form (ADR-0021): BSI data sometimes references a control by a synthetic,
 * underscore-prefixed UUID (`_0573247f-...`) instead of its literal id, because OSCAL ids must be
 * valid NCNames. Such a reference resolves by matching the referenced control's `alt-identifier`
 * prop (case-insensitively), not its `id`. `indexCatalogControls` indexes every control under
 * both forms in the same map — a `_`-prefixed key can never collide with a real BSI mnemonic id.
 */
import { ArtifactRepository } from './artifactRepository';
import type { StoredArtifact } from './db';
import type { Catalog, CatalogGroup } from '@/models/catalog';
import type { Control, Parameter } from '@/models/control';
import { activeControlEntries, isWithdrawn } from '@/models/controlDiff';
import type { BackMatter, OscalArtifactType } from '@/models/oscalBase';
import { getControlAltIdentifier, getControlHeadline } from '@/models/controlDisplay';
import { candidateFromRecord, resolveReference, resolvedWorkspaceValue, type ReferenceCandidate } from './referenceResolution';

const ALT_ID_REF_RE = /^_[0-9a-fA-F-]{36}$/;

/**
 * Normalizes a `control-id` reference for map lookup/indexing: the `_{uuid}` alt-identifier form
 * (ADR-0021) is lowercased for case-insensitive matching; a literal BSI id passes through
 * unchanged (those are case-sensitive mnemonics, e.g. `SENS.4.1.2`).
 */
export function normalizeControlIdKey(controlId: string): string {
  return ALT_ID_REF_RE.test(controlId) ? controlId.toLowerCase() : controlId;
}

/** Every key a control can be referred to by: its id and, if it has an alt-identifier, `_{uuid}` (ADR-0021). */
export function controlIdKeys(control: Control): string[] {
  const altId = getControlAltIdentifier(control);
  return [control.id, ...(altId ? [normalizeControlIdKey(`_${altId}`)] : [])];
}

export interface ResolvedControl {
  control: Control;
  catalogUuid: string;
  catalogTitle: string;
  /** public/library path of the source catalog, if known (for the viewer hand-off, ADR-0008). */
  catalogLibraryPath?: string;
}

function walkControls(
  controls: Control[] | undefined,
  visit: (c: Control) => void,
): void {
  for (const c of controls ?? []) {
    visit(c);
    walkControls(c.controls, visit); // nested (enhancement) controls
  }
}

function walkGroups(groups: CatalogGroup[] | undefined, visit: (c: Control) => void): void {
  for (const g of groups ?? []) {
    walkControls(g.controls, visit);
    walkGroups(g.groups, visit);
  }
}

/** A plain control list as the same `id → Control` map (with `_{uuid}` aliases) a catalog gets. */
export function indexControls(controls: Control[]): Map<string, Control> {
  return indexCatalogControls({ controls });
}

/** Flatten every control (top-level, grouped, nested) of a catalog into a `id → Control` map. */
export function indexCatalogControls(catalog: Partial<Catalog>): Map<string, Control> {
  const index = new Map<string, Control>();
  const add = (c: Control) => {
    for (const key of controlIdKeys(c)) if (!index.has(key)) index.set(key, c);
  };
  walkControls(catalog.controls, add);
  walkGroups(catalog.groups, add);
  return index;
}

/**
 * Every control's canonical `[id, Control]` entry, exactly once — unlike raw `Map.entries()` on
 * an `indexCatalogControls` result. That map deliberately dual-keys a control under both its
 * literal id and its `_{uuid}` alt-identifier form (ADR-0021), so any two different id references
 * to the same control resolve via a single O(1) lookup; a caller that instead wants "the set of
 * controls" (a checklist row per control, a count of matched controls) must not iterate the raw
 * map, or a control with an alt-identifier appears twice. Filters to the entries whose key is the
 * control's own `id` — the alt-identifier-keyed duplicate entry's key never equals that.
 */
export function uniqueCatalogControlEntries(controlsById: Map<string, Control>): [string, Control][] {
  return [...controlsById.entries()].filter(([id, control]) => id === control.id);
}

/** A single workspace catalog, with its controls indexed by id (for source-scoped pickers). */
export interface CatalogEntry {
  uuid: string;
  title: string;
  controlsById: Map<string, Control>;
  /** public/library path of the catalog, if known (for the viewer hand-off, ADR-0008). */
  libraryPath?: string;
  /** Identity facts for reference resolution (ADR-0054); absent → uuid and title only. */
  reference?: Omit<ReferenceCandidate<unknown>, 'value' | 'type'>;
  /** Controls this source dropped in updates, indexed like `controlsById` (ADR-0055 §4). */
  removedControlsById?: Map<string, Control>;
}

/**
 * A workspace profile as a `control-implementation.source` candidate (T-205): its own effective
 * control set, already resolved (recursively, through profile-of-profile imports too — T-206) by
 * the caller into a plain `id -> Control` map. This module stays free of any dependency on
 * `profileImportResolution.ts`/the `Profile` model on purpose — that module already imports
 * *this* one (`indexCatalogControls`/`uniqueCatalogControlEntries`), so resolving a profile's
 * controls here too would be a cycle. The orchestration (fetch profiles, call
 * `resolveProfileEffectiveControls`, build this list) lives in `workspaceIndex.ts` instead.
 */
export interface ProfileSourceEntry {
  uuid: string;
  title: string;
  controlsById: Map<string, Control>;
  /** Identity facts for reference resolution (ADR-0054); absent → uuid and title only. */
  reference?: Omit<ReferenceCandidate<unknown>, 'value' | 'type'>;
  /** The catalogs it builds on, through all levels: where its controls come from (ADR-0008). */
  catalogUuids?: string[];
  /** True when every import resolved, so an absent control is known to be absent (ADR-0055 §3). */
  complete?: boolean;
  /** Controls this source or one it builds on dropped in updates, indexed like `controlsById` (ADR-0055 §4). */
  removedControlsById?: Map<string, Control>;
}

/** Reference facts of a stored record, as source entries carry them (ADR-0054). */
export function referenceFactsOf(record: StoredArtifact): Omit<ReferenceCandidate<unknown>, 'value' | 'type'> {
  const c = candidateFromRecord(record);
  return {
    documentIds: c.documentIds,
    uuids: c.uuids,
    fileNames: c.fileNames,
    title: c.title,
    ...(c.libraryPath ? { libraryPath: c.libraryPath } : {}),
  };
}

/** A `control-implementation.source` candidate, catalog or profile, in the shape the source-scoped
 * pickers (T-142/T-205) need regardless of which kind it is. */
export interface SourceEntry {
  kind: 'catalog' | 'profile';
  uuid: string;
  title: string;
  controlsById: Map<string, Control>;
  /** Itself, or the catalogs a profile builds on; ask `catalogLibraryPathOf` for the one of a control. */
  catalogUuids: string[];
  reference?: Omit<ReferenceCandidate<unknown>, 'value' | 'type'>;
  /** ADR-0055: see `ProfileSourceEntry`; a catalog is always complete. */
  complete?: boolean;
  removedControlsById?: Map<string, Control>;
}

export interface CatalogIndex {
  /** control-id → ResolvedControl, catalogs only (first catalog wins on collision) — backs the
   * *unscoped* picker (SSPs have no per-requirement source, `allControlIdOptions`). */
  byControlId: Map<string, ResolvedControl>;
  /** per-catalog entries, in workspace order (drives the source→catalog picker, T-142). */
  catalogs: CatalogEntry[];
  catalogCount: number;
  /** per-profile entries (T-205) — a profile is also a valid `control-implementation.source`. */
  profiles: ProfileSourceEntry[];
}

/** Catalog and profile source entries combined, for the source-scoped pickers (T-142/T-205). */
function combinedSourceEntries(index: CatalogIndex): SourceEntry[] {
  return [
    ...index.catalogs.map(
      (c): SourceEntry => ({
        kind: 'catalog',
        uuid: c.uuid,
        title: c.title,
        controlsById: c.controlsById,
        catalogUuids: [c.uuid],
        ...(c.reference ? { reference: c.reference } : {}),
        complete: true,
        ...(c.removedControlsById ? { removedControlsById: c.removedControlsById } : {}),
      }),
    ),
    ...index.profiles.map(
      (p): SourceEntry => ({
        kind: 'profile',
        uuid: p.uuid,
        title: p.title,
        controlsById: p.controlsById,
        catalogUuids: p.catalogUuids ?? [],
        ...(p.reference ? { reference: p.reference } : {}),
        complete: p.complete ?? false,
        ...(p.removedControlsById ? { removedControlsById: p.removedControlsById } : {}),
      }),
    ),
  ];
}

/** Build a resolution index from a set of stored catalogs, plus optional already-resolved profile
 * source entries (T-205 — see `ProfileSourceEntry`'s doc comment for why they're pre-resolved). */
export function buildCatalogIndex(catalogs: StoredArtifact<Catalog>[], profiles: ProfileSourceEntry[] = []): CatalogIndex {
  const byControlId = new Map<string, ResolvedControl>();
  const entries: CatalogEntry[] = [];
  for (const rec of catalogs) {
    const libraryPath = rec.identity?.libraryPath ?? (rec as { libraryPath?: string }).libraryPath;
    const controlsById = indexCatalogControls(rec.artifact);
    entries.push({
      uuid: rec.uuid,
      title: rec.artifact.metadata.title,
      controlsById,
      ...(libraryPath ? { libraryPath } : {}),
      reference: referenceFactsOf(rec),
      ...(rec.removedControls?.length ? { removedControlsById: indexControls(rec.removedControls) } : {}),
    });
    for (const [id, control] of controlsById) {
      if (!byControlId.has(id)) {
        byControlId.set(id, {
          control,
          catalogUuid: rec.uuid,
          catalogTitle: rec.artifact.metadata.title,
          ...(libraryPath ? { catalogLibraryPath: libraryPath } : {}),
        });
      }
    }
  }
  return { byControlId, catalogs: entries, catalogCount: catalogs.length, profiles };
}

/** A control-implementation `source` href → the referenced catalog/profile uuid (strips a leading `#`). */
export function sourceToRefUuid(source: string | undefined): string | undefined {
  if (!source) return undefined;
  return source.startsWith('#') ? source.slice(1) : source;
}

/**
 * Resolve a `source` href to a workspace catalog/profile through the shared reference resolver
 * (ADR-0054; back-matter indirection per item 5/ADR-0024): document-id, uuid, path, title. A bare
 * uuid is accepted (T-142's original form). Workspace only — a library-only source has no controls
 * to pick from until adopted.
 */
function resolveSourceUuid(
  source: string | undefined,
  backMatter: BackMatter | undefined,
  index: CatalogIndex,
  targetTypes: readonly OscalArtifactType[],
): string | undefined {
  const sources = combinedSourceEntries(index);
  const r = resolveReference<SourceEntry>(
    { href: source, backMatter, allowBareRef: true },
    {
      targetTypes,
      candidates: sources.map((e) => ({
        value: e,
        type: e.kind,
        documentIds: [],
        uuids: [e.uuid],
        fileNames: [],
        title: e.title,
        ...e.reference,
      })),
      library: [],
    },
  );
  return resolvedWorkspaceValue(r)?.uuid;
}

/**
 * The workspace catalog or profile referenced by a `source`, if any (T-205 — a profile's own
 * candidates are its effective control set, T-206). `backMatter` enables the back-matter-mediated
 * resolution above; omit it to get the legacy direct-uuid-only behavior (e.g. callers with no
 * artifact context).
 */
export function findSourceEntry(
  index: CatalogIndex,
  source: string | undefined,
  backMatter?: BackMatter,
  targetTypes: readonly OscalArtifactType[] = ['catalog', 'profile'],
): SourceEntry | undefined {
  const refUuid = resolveSourceUuid(source, backMatter, index, targetTypes);
  return refUuid ? combinedSourceEntries(index).find((s) => s.uuid === refUuid) : undefined;
}

/** Library path of the catalog that a control of `source` comes from, for the viewer (ADR-0008). Other catalogs can have the same control id. */
export function catalogLibraryPathOf(index: CatalogIndex, source: SourceEntry, controlId: string): string | undefined {
  const key = normalizeControlIdKey(controlId);
  return index.catalogs.find((c) => source.catalogUuids.includes(c.uuid) && c.controlsById.has(key))?.libraryPath;
}

/** Look up a source entry directly by its own uuid (not via a `source` href) — used when a picker
 * offers a raw workspace uuid to "upgrade" into a back-matter-mediated reference (item 5). */
export function findSourceEntryByUuid(index: CatalogIndex, uuid: string): SourceEntry | undefined {
  return combinedSourceEntries(index).find((s) => s.uuid === uuid);
}

/** Source-picker options for `control-implementation.source` (ref is the `#uuid` written to the
 * model) — every workspace catalog and profile (T-205). */
export function sourceOptions(index: CatalogIndex): { ref: string; uuid: string; title: string; kind: 'catalog' | 'profile' }[] {
  return combinedSourceEntries(index).map((s) => ({ ref: `#${s.uuid}`, uuid: s.uuid, title: s.title, kind: s.kind }));
}

/** Control-ids available under a chosen source (empty for an unresolved/free-text source). */
export function controlIdsForSource(
  index: CatalogIndex,
  source: string | undefined,
  backMatter?: BackMatter,
): string[] {
  const entry = findSourceEntry(index, source, backMatter);
  return entry ? [...entry.controlsById.keys()] : [];
}

export interface ControlIdOption {
  value: string;
  label: string;
}

/**
 * Control-id datalist options for a chosen source (item 7, ADR-0024): `value` is the literal id
 * or `_{uuid}` alt-id form actually written to `control-id`; `label` is the resolved control's
 * headline ("{label|id} {title}", ADR-0016) so the picker shows something readable instead of a
 * raw id/uuid. Withdrawn controls are not offered (ADR-0055).
 */
export function controlIdOptionsForSource(
  index: CatalogIndex,
  source: string | undefined,
  backMatter?: BackMatter,
): ControlIdOption[] {
  const entry = findSourceEntry(index, source, backMatter);
  if (!entry) return [];
  // Each control once, by its own id: the `_{uuid}` alias key still resolves (ADR-0021) but would
  // show as a second, identical-looking option (ADR-0021 amendment 2026-12-12).
  return activeControlEntries(uniqueCatalogControlEntries(entry.controlsById)).map(([id, control]) => ({
    value: id,
    label: getControlHeadline(control),
  }));
}

/** Same as `controlIdOptionsForSource`, unscoped across every workspace catalog (SSPs have no per-requirement source). */
export function allControlIdOptions(index: CatalogIndex): ControlIdOption[] {
  return [...index.byControlId.entries()]
    .filter(([id, resolved]) => id === resolved.control.id && !isWithdrawn(resolved.control))
    .map(([id, resolved]) => ({
      value: id,
      label: getControlHeadline(resolved.control),
    }));
}

/** Parameters of a control within a chosen source — the valid `set-parameter.param-id` picks (ADR-0016). */
export function paramsForControl(
  index: CatalogIndex,
  source: string | undefined,
  controlId: string,
  backMatter?: BackMatter,
): Parameter[] {
  const entry = findSourceEntry(index, source, backMatter);
  return entry?.controlsById.get(normalizeControlIdKey(controlId))?.params ?? [];
}

/**
 * Resolve a control within a chosen source (item 3, ADR-0030) — the source-scoped counterpart to
 * `resolveControl` (which is unscoped, for SSPs). Used to show the actual control content next to
 * an implemented-requirement's editor fields instead of just the raw id. `catalogUuid`/
 * `catalogTitle` below name the *source* entry's uuid/title regardless of kind (T-205) — kept as
 * historically named since `ResolvedControl` is shared with the unscoped, catalog-only path too.
 */
export function resolveControlForSource(
  index: CatalogIndex,
  source: string | undefined,
  controlId: string,
  backMatter?: BackMatter,
): ResolvedControl | undefined {
  const entry = findSourceEntry(index, source, backMatter);
  const control = entry?.controlsById.get(normalizeControlIdKey(controlId));
  if (!entry || !control) return undefined;
  const catalogLibraryPath = catalogLibraryPathOf(index, entry, controlId);
  return {
    control,
    catalogUuid: entry.uuid,
    catalogTitle: entry.title,
    ...(catalogLibraryPath ? { catalogLibraryPath } : {}),
  };
}

/** Load all workspace catalogs and build the resolution index (catalogs only — see
 * `workspaceIndex.ts` for the profile-aware version used by the source picker, T-205). */
export async function loadCatalogIndex(): Promise<CatalogIndex> {
  const catalogs = await ArtifactRepository.forType<Catalog>('catalog').getAll();
  return buildCatalogIndex(catalogs);
}

export function resolveControl(index: CatalogIndex, controlId: string): ResolvedControl | undefined {
  return index.byControlId.get(normalizeControlIdKey(controlId));
}

/**
 * Resolve a control through a `source` first — an SSP's import-profile href or a
 * control-implementation's `source`, so a profile's tailoring (ADR-0050 §5) shows — then, when
 * that source does not resolve or lacks the control, through any workspace catalog as before.
 */
export function resolveControlScoped(
  index: CatalogIndex,
  source: string | undefined,
  controlId: string,
  backMatter?: BackMatter,
): ResolvedControl | undefined {
  return (source ? resolveControlForSource(index, source, controlId, backMatter) : undefined) ?? resolveControl(index, controlId);
}
