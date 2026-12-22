/**
 * Generic workspace-store factory shared by every artifact feature (component-definitions,
 * SSPs, …). Wraps the artifact repository so views stay declarative. Decision IDs: ADR-0002, ADR-0004, ADR-0043.
 */
import { create, type StoreApi, type UseBoundStore } from 'zustand';
import { ArtifactRepository } from '@/data/artifactRepository';
import { parseOscalUpload } from '@/data/fileIo';
import {
  identityWroteRecord,
  importWithIdentity,
  type IdentityImportResult,
  type IdentityResolver,
} from '@/data/identityImport';
import type { StoredArtifact } from '@/data/db';
import type { ImportWarning, OscalArtifactType } from '@/models/oscalBase';
import { createSelectionSlice, type SelectionSlice } from './selectionSlice';

/** Minimal shape every OSCAL artifact model satisfies (via OscalArtifact). */
export interface ArtifactLike {
  uuid: string;
  metadata: { title: string };
}

export interface ArtifactStoreState<T extends ArtifactLike> extends SelectionSlice {
  items: StoredArtifact<T>[];
  loading: boolean;
  error: string | null;
  /** Non-blocking warnings from the most recent import (e.g. off-version OSCAL, ADR-0007);
   *  structured so the list page can localize them (ADR-0012, src/shared/importMessages.ts). */
  warnings: ImportWarning[];
  load: () => Promise<void>;
  /**
   * Import from OSCAL JSON text, once per document (ADR-0043): same document + same version →
   * `already-loaded`; another version → `resolve` decides (default: cancel, never overwrite unasked).
   * A uuid held by a different document still imports as a copy with a new uuid (Q7).
   */
  importFromText: (text: string, resolve?: IdentityResolver) => Promise<IdentityImportResult>;
  remove: (uuid: string) => Promise<void>;
  /** Bulk delete (ADR-0027): one reload afterward, not one per item; clears the selection. */
  removeMany: (uuids: string[]) => Promise<void>;
}

/**
 * Build a Zustand store bound to one artifact type.
 * @param type      OSCAL artifact type (selects the object store).
 * @param typeLabel human-readable label used in error messages (e.g. "component-definition").
 */
export function createArtifactStore<T extends ArtifactLike>(
  type: OscalArtifactType,
  typeLabel: string,
): UseBoundStore<StoreApi<ArtifactStoreState<T>>> {
  const repo = (): ArtifactRepository<T> => ArtifactRepository.forType<T>(type);

  return create<ArtifactStoreState<T>>((set, get) => ({
    ...createSelectionSlice<ArtifactStoreState<T>>(set, get),
    items: [],
    loading: false,
    error: null,
    warnings: [],

    load: async () => {
      set({ loading: true, error: null });
      try {
        const items = await repo().getAll();
        items.sort((a, b) => a.artifact.metadata.title.localeCompare(b.artifact.metadata.title));
        set({ items, loading: false });
      } catch (e) {
        set({ loading: false, error: e instanceof Error ? e.message : String(e) });
      }
    },

    importFromText: async (text: string, resolve?: IdentityResolver) => {
      set({ warnings: [] });
      const parsed = parseOscalUpload<T>(text);
      if (parsed.type !== type) {
        throw new Error(`Expected a ${typeLabel}, got ${parsed.type}.`);
      }
      const result = await importWithIdentity(
        { type, artifact: parsed.record.artifact, origin: parsed.record.origin, source: 'upload', document: parsed.document },
        resolve,
      );
      await get().load();
      // ADR-0007 version warnings concern what was imported: none when nothing was written (ADR-0043).
      set({ warnings: identityWroteRecord(result) ? parsed.warnings : [] });
      return result;
    },

    remove: async (uuid: string) => {
      await repo().delete(uuid);
      await get().load();
      const nextSelected = new Set(get().selected);
      nextSelected.delete(uuid);
      set({ selected: nextSelected });
    },

    removeMany: async (uuids: string[]) => {
      const r = repo();
      await Promise.all(uuids.map((uuid) => r.delete(uuid)));
      await get().load();
      set({ selected: new Set() });
    },
  }));
}
