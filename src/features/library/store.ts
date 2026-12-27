/**
 * BSI library browser store. Lists the bundled manifest (read at startup) and adopts items into
 * the workspace on demand. Keeps the thrown error itself (not just its text) so the page can
 * localize upstream failures (ADR-0039) and version-policy warnings (ADR-0007).
 * Decision IDs: ADR-0005, ADR-0004, ADR-0007, ADR-0010, ADR-0039, ADR-0043.
 */
import type { OscalArtifactType } from '@/models/oscalBase';
import { create } from 'zustand';
import {
  DEFAULT_LIBRARY_CATEGORIES,
  DEFAULT_LIBRARY_PUBLISHERS,
  getLibraryManifest,
  loadLibraryArtifact,
  adoptLibraryArtifact,
  type LibraryManifestEntry,
} from '@/data/libraryLoader';
import type { UpstreamProblem } from '@/data/upstreamFetch';
import {
  identityWroteRecord,
  type IdentityImportResult,
  type IdentityResolver,
} from '@/data/identityImport';
import type { ImportWarning } from '@/models/oscalBase';

export interface LibraryState {
  items: LibraryManifestEntry[];
  /** The type filter; empty shows every type (ADR-0065). Kept here so it survives leaving the page. */
  categories: ReadonlySet<string>;
  /** The publisher filter, in the same way (ADR-0112). */
  publishers: ReadonlySet<string>;
  busyPath: string | null;
  warning: string | null;
  /** structured reason for `warning`, for a localized toast (ADR-0039). */
  warningProblem: UpstreamProblem | null;
  /** ADR-0007 version-policy warnings of the last adopted file (localized by the page). */
  versionWarnings: ImportWarning[];
  error: unknown;
  /** the error as thrown (e.g. `UpstreamLoadError`), for a localized toast (ADR-0039). */
  /** Title of the last adopt that added a new record (outcome `new`; ADR-0043 outcomes in `identityResult`). */
  adoptedTitle: string | null;
  /** Workspace type + uuid of the last adopt that wrote a record — new, updated or kept both (for the compliance warning, ADR-0040). */
  adoptedRef: { type: OscalArtifactType; uuid: string } | null;
  /** ADR-0043 identity outcome of the last adopt (already loaded, updated, kept both, …). */
  identityResult: IdentityImportResult | null;
  setCategories: (categories: ReadonlySet<string>) => void;
  setPublishers: (publishers: ReadonlySet<string>) => void;
  /** Adopt once per document (ADR-0043); `resolve` answers the version / conflict question. */
  adopt: (entry: LibraryManifestEntry, resolve?: IdentityResolver) => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set) => ({
  items: getLibraryManifest().entries,
  categories: DEFAULT_LIBRARY_CATEGORIES,
  publishers: DEFAULT_LIBRARY_PUBLISHERS,
  busyPath: null,
  warning: null,
  warningProblem: null,
  versionWarnings: [],
  error: null,
  adoptedTitle: null,
  adoptedRef: null,
  identityResult: null,

  setCategories: (categories) => set({ categories }),
  setPublishers: (publishers) => set({ publishers }),

  adopt: async (entry, resolve) => {
    set({
      busyPath: entry.path,
      error: null,
      warning: null,
      warningProblem: null,
      versionWarnings: [],
      adoptedTitle: null,
      adoptedRef: null,
      identityResult: null,
    });
    try {
      const loaded = await loadLibraryArtifact(entry);
      const result = await adoptLibraryArtifact(loaded, resolve);
      const wrote = identityWroteRecord(result);
      set({
        busyPath: null,
        adoptedTitle: result.outcome === 'new' ? entry.title : null,
        adoptedRef: wrote && result.uuid ? { type: loaded.type, uuid: result.uuid } : null,
        identityResult: result,
        warning: loaded.warning ?? null,
        warningProblem: loaded.problem ?? null,
        // ADR-0007 version warnings concern what was imported: none when nothing was written (ADR-0043).
        versionWarnings: wrote ? loaded.versionWarnings : [],
      });
    } catch (e) {
      set({ busyPath: null, error: e });
    }
  },
}));
