/**
 * App configuration constants. Decision IDs: ADR-0002, ADR-0005, ADR-0008, ADR-0015, ADR-0029,
 * ADR-0039, ADR-0061.
 * Deliberately free of `@/assets/*` image imports: e2e specs import this module directly under
 * Node (not through Vite), and a binary asset import here would break that transform (ADR-0029)
 * — asset resolution for HERO_BACKGROUND lives in src/app/heroBackground.ts instead. For the same
 * reason the library-index JSON import carries `with { type: 'json' }` (Node ESM requires it).
 */
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import libraryIndex from '@/data/library-index.json' with { type: 'json' };
import otherLibraries from '@/data/library-others.json' with { type: 'json' };

/** Vite `base` / GitHub Pages sub-path (mirrors `vite.config.ts`'s `base`, ADR-0002). Kept as a
 * plain constant, not `import.meta.env.BASE_URL` — this module is imported directly under Node
 * by e2e specs (see file-level note above), where Vite's env replacement isn't available. */
export const BASE_PATH = '/talos/';
export const VIEWER_URL = 'https://bsi-community.github.io/Stand-der-Technik-Viewer/';
export const DEFAULT_LANGUAGE: 'de' | 'en' = 'de';
export const MAX_EMBEDDED_FILE_BYTES = 5 * 1024 * 1024;

/**
 * Raw base for BSI Stand-der-Technik-Bibliothek content (CORS `*`), used lazily (ADR-0005).
 * Follows BSI's live `main` branch, not a pinned commit (ADR-0039, PO decision Q1).
 */
export const LIBRARY_RAW_BASE =
  'https://raw.githubusercontent.com/BSI-Bund/Stand-der-Technik-Bibliothek/main/';
/** Licence of the BSI library content (surfaced in the browser + README, ADR-0005). */
export const LIBRARY_LICENSE = 'CC-BY-SA-4.0';

/**
 * Repo-relative paths of the BSI namespace CSVs. Recorded in the generated library index
 * (tools/gen-library-index.mjs locates them by file name), so one regeneration after an upstream
 * move fixes the library *and* the namespaces together (ADR-0039).
 */
export const LIBRARY_NAMESPACE_PATHS: { targetObjectCategories: string; threats: string } = {
  targetObjectCategories: libraryIndex.namespaces.targetObjectCategories,
  threats: libraryIndex.namespaces.threats,
};

/** The libraries besides BSI's, by the first part of their paths; a BSI path never starts with one of them (ADR-0112). */
export const OTHER_LIBRARIES: Readonly<Record<string, { publisher: string; source: string; rawBase: string; license: string }>> = otherLibraries.sources;

/** Is this path one of BSI's own library, not of another publisher's? */
export const isBsiLibraryPath = (path: string): boolean => !Object.hasOwn(OTHER_LIBRARIES, path.split('/')[0]!);

/** The library path of a public address, or undefined; the inverse of `libraryRawUrl`. Still encoded. */
export function libraryPathOfUrl(url: string): string | undefined {
  if (url.startsWith(LIBRARY_RAW_BASE)) return url.slice(LIBRARY_RAW_BASE.length);
  const other = Object.entries(OTHER_LIBRARIES).find(([, l]) => url.startsWith(l.rawBase));
  return other && `${other[0]}/${url.slice(other[1].rawBase.length)}`;
}

/** Absolute raw URL for a library path; encoded per segment (BSI paths contain spaces and `+`). */
export function libraryRawUrl(path: string): string {
  const [first, ...rest] = path.replace(/^\/+/, '').split('/');
  if (!isBsiLibraryPath(path)) return OTHER_LIBRARIES[first!]!.rawBase + rest.map((segment) => encodeURIComponent(segment)).join('/');
  const encoded = path
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return LIBRARY_RAW_BASE + encoded;
}

/** BSI target-object-category (Zielobjektkategorie) namespace CSV, live-fetched (ADR-0026). */
export const TARGET_OBJECT_CATEGORIES_URL = libraryRawUrl(LIBRARY_NAMESPACE_PATHS.targetObjectCategories);

/** BSI elementary-threats (`basethreats.csv`) namespace CSV, live-fetched (ADR-0035). */
export const THREATS_CATALOG_URL = libraryRawUrl(LIBRARY_NAMESPACE_PATHS.threats);

/** BSI's rules for OSCAL files (JSON schema "overlay"), live-fetched with a bundled fallback (ADR-0061). */
export const BSI_OVERLAY_URL = libraryRawUrl(libraryIndex.schemas.overlay);

/** The two hero backgrounds supplied for the landing page (ADR-0029); resolved to an asset URL
 * by src/app/heroBackground.ts (kept out of this module — see the file-level note above). */
export type HeroBackgroundKey = 'epic' | 'simple';

/**
 * Which hero background the landing page shows — a single global choice for every user, not a
 * per-user preference (ADR-0029). Change this constant and redeploy to switch it app-wide.
 */
export const HERO_BACKGROUND: HeroBackgroundKey = 'epic';

/**
 * The address that opens a document of the BSI library in the external Stand-der-Technik-Viewer, which reads the full public address
 * from `?url=` (ADR-0008). None without a library path: the viewer would open empty.
 */
export function viewerHref(libraryPath: string | undefined): string | undefined {
  return libraryPath ? `${VIEWER_URL}?url=${encodeURIComponent(libraryRawUrl(libraryPath))}` : undefined;
}

/**
 * Runtime configuration schema (T-025, ADR-0002 §"Runtime requirements"). Aggregates the
 * constants above into the single shape validated at boot (`main.tsx`) — fail fast with a clear
 * error rather than run with a broken value.
 */
export interface TalosConfig {
  basePath: string;
  library: {
    rawBase: string;
    /** Repo-relative namespace CSV paths (from the library index, ADR-0039). */
    namespaces: { targetObjectCategories: string; threats: string };
  };
  viewerUrl: string;
  defaultLanguage: 'de' | 'en';
  oscalVersion: string;
  backMatter: {
    maxEmbeddedFileBytes: number;
  };
}

/** The app's single validated runtime config instance. */
export const TALOS_CONFIG: TalosConfig = {
  basePath: BASE_PATH,
  library: {
    rawBase: LIBRARY_RAW_BASE,
    namespaces: LIBRARY_NAMESPACE_PATHS,
  },
  viewerUrl: VIEWER_URL,
  defaultLanguage: DEFAULT_LANGUAGE,
  oscalVersion: OSCAL_AUTHORING_VERSION,
  backMatter: {
    maxEmbeddedFileBytes: MAX_EMBEDDED_FILE_BYTES,
  },
};

function isAbsoluteHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Validate a `TalosConfig`, returning every violation found (not just the first) so a boot-time
 * error can list them all at once. An empty array means the config is valid.
 */
export function validateConfig(config: TalosConfig): string[] {
  const errors: string[] = [];

  if (!config.basePath.startsWith('/')) {
    errors.push(`basePath must start with "/", got "${config.basePath}"`);
  }
  if (!isAbsoluteHttpUrl(config.library.rawBase)) {
    errors.push(`library.rawBase must be an absolute http(s) URL, got "${config.library.rawBase}"`);
  }
  for (const key of ['targetObjectCategories', 'threats'] as const) {
    const path: unknown = config.library.namespaces?.[key];
    if (typeof path !== 'string' || path.trim() === '' || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('/')) {
      errors.push(
        `library.namespaces.${key} must be a non-empty repo-relative path (regenerate src/data/library-index.json), got "${String(path)}"`,
      );
    }
  }
  if (!isAbsoluteHttpUrl(config.viewerUrl)) {
    errors.push(`viewerUrl must be an absolute http(s) URL, got "${config.viewerUrl}"`);
  }
  if (config.defaultLanguage !== 'de' && config.defaultLanguage !== 'en') {
    errors.push(`defaultLanguage must be "de" or "en", got "${String(config.defaultLanguage)}"`);
  }
  if (config.oscalVersion !== OSCAL_AUTHORING_VERSION) {
    errors.push(
      `oscalVersion must be "${OSCAL_AUTHORING_VERSION}", got "${config.oscalVersion}"`,
    );
  }
  if (
    !Number.isInteger(config.backMatter.maxEmbeddedFileBytes) ||
    config.backMatter.maxEmbeddedFileBytes <= 0
  ) {
    errors.push(
      `backMatter.maxEmbeddedFileBytes must be a positive integer, got ${config.backMatter.maxEmbeddedFileBytes}`,
    );
  }

  return errors;
}
