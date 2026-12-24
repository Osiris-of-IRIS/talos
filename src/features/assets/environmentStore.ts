/**
 * Loading a whole environment: the shipped example or a saved zip, and then the BSI library documents it names. The second
 * part takes a while and goes on when the user leaves the page, so its progress lives here.
 * Decision IDs: ADR-0081, ADR-0042, ADR-0063.
 */
import { create } from 'zustand';
import type { EnvironmentStored } from '@/data/environment';
import type { LibraryDocumentResult } from '@/data/libraryDocuments';
import type { WorkspaceLoadMode } from '@/models/assetWorkspaceMerge';
import { parseLibraryDocumentList, type LibraryDocumentRef } from '@/models/libraryDocumentList';
import { logger } from '@/shared/logger';
import type { ExampleLoadResult } from './exampleWorkspace';
import { useAssetsStore } from './store';

export interface EnvironmentState {
  /** `library`: assets and documents are there, BSI's documents follow. */
  phase: 'idle' | 'loading' | 'library';
  source: 'example' | 'file' | null;
  /** Being loaded from the library, and how many are done. */
  wanted: readonly LibraryDocumentRef[];
  done: number;
  results: readonly LibraryDocumentResult[];
  /** Changes when the workspace got something new. */
  loads: number;
  /** These resolve when assets and documents are there; the library documents follow. */
  loadExample: (mode: WorkspaceLoadMode) => Promise<ExampleLoadResult>;
  loadFile: (bytes: Uint8Array) => Promise<EnvironmentStored>;
  /** The library documents that failed, once more. */
  retry: () => Promise<void>;
}

export const useEnvironmentStore = create<EnvironmentState>((set, get) => {
  const loadLibrary = async (wanted: readonly LibraryDocumentRef[], before: readonly LibraryDocumentResult[] = []) => {
    set({ phase: 'library', wanted, done: 0, results: before });
    let results: readonly LibraryDocumentResult[];
    try {
      // On demand, like the zip: this store is part of the homepage and so of the first load (ADR-0074).
      const { loadLibraryDocuments } = await import('@/data/libraryDocuments');
      results = await loadLibraryDocuments(wanted, { onProgress: (done) => set({ done }) });
    } catch (error) {
      logger.error('Library documents of an environment could not be loaded', ['ADR-0081'], { error: String(error) });
      results = wanted.map((ref) => ({ ref, outcome: 'failed' }));
    }
    set((s) => ({ phase: 'idle', results: [...before, ...results], loads: s.loads + 1 }));
  };
  const load = async <T>(source: 'example' | 'file', store: () => Promise<{ result: T; library: LibraryDocumentRef[] }>): Promise<T> => {
    set({ phase: 'loading', source, wanted: [], done: 0, results: [] });
    try {
      const { result, library } = await store();
      set((s) => ({ loads: s.loads + 1 }));
      void loadLibrary(library);
      return result;
    } catch (error) {
      set({ phase: 'idle', source: null });
      throw error;
    }
  };
  return {
    phase: 'idle',
    source: null,
    wanted: [],
    done: 0,
    results: [],
    loads: 0,

    loadExample: (mode) =>
      load('example', async () => {
        const list = await import('@/data/examples/community-institute-library-documents.json');
        return { result: await useAssetsStore.getState().loadExample(mode), library: parseLibraryDocumentList(JSON.stringify(list.default)) };
      }),

    loadFile: (bytes) =>
      load('file', async () => {
        const { readEnvironmentZip, storeEnvironment } = await import('@/data/environment');
        const environment = readEnvironmentZip(bytes);
        const result = await storeEnvironment(environment);
        await useAssetsStore.getState().load();
        return { result, library: environment.library };
      }),

    retry: async () => {
      const { phase, results } = get();
      if (phase !== 'idle') return;
      const failed = results.filter((r) => r.outcome === 'failed');
      await loadLibrary(
        failed.map((r) => r.ref),
        results.filter((r) => r.outcome !== 'failed'),
      );
    },
  };
});
