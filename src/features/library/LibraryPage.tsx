// BSI library browser: list read-only library artifacts, adopt into the workspace. Kinds TALOS
// cannot open yet (mapping collections, PO Q11) are listed as "not supported yet", never adopted.
// Adopting the same document again never adds a copy (ADR-0043).
// Entries can be filtered by keyword (any selected keyword matches) and show a note when written in
// another language than the UI (ADR-0045). Entries already in the workspace say so, and whether the
// library version is newer than the copy (ADR-0046).
// Decision IDs: ADR-0005, ADR-0006, ADR-0010, ADR-0012, ADR-0039, ADR-0043, ADR-0045, ADR-0046.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { LanguageNote } from '@/features/shared/LanguageNote';
import { Link } from 'react-router-dom';
import { LIBRARY_LICENSE } from '@/config';
import {
  DEFAULT_LIBRARY_CATEGORIES,
  getLibraryManifest,
  isAdoptableLibraryEntry,
  type LibraryManifestEntry,
} from '@/data/libraryLoader';
import { useLibraryStore } from './store';
import { useLibraryAdopt } from './useLibraryAdopt';
import { useI18n } from '@/shared/i18n';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { libraryEntryStatus } from '@/models/publishedVersion';

const LIBRARY_TYPES: OscalArtifactType[] = ['catalog', 'profile', 'componentDefinition'];

/** The workspace's catalogs, profiles and component-definitions, reloadable after an adopt (ADR-0046). */
function useWorkspaceCopies(): [Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>>, () => void] {
  const [copies, setCopies] = useState<Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>>>({});
  const reload = useCallback(() => {
    void Promise.all(LIBRARY_TYPES.map((type) => ArtifactRepository.forType<OscalArtifact>(type).getAll())).then((lists) =>
      setCopies(Object.fromEntries(LIBRARY_TYPES.map((type, i) => [type, lists[i]]))),
    );
  }, []);
  useEffect(reload, [reload]);
  return [copies, reload];
}

export function LibraryPage() {
  const { t } = useI18n();
  // ADR-0043: adopting a document that is already loaded asks (other version) or just says so.
  const { adoptEntry, dialog: identityDialog } = useLibraryAdopt();
  const [copies, reloadCopies] = useWorkspaceCopies();
  const { items, showAdvanced, busyPath, toggleAdvanced } = useLibraryStore();
  const manifest = getLibraryManifest();
  const [selectedKeywords, setSelectedKeywords] = useState<ReadonlySet<string>>(new Set());
  const inCategories = items.filter((e) => showAdvanced || DEFAULT_LIBRARY_CATEGORIES.has(e.category));
  const keywords = useMemo(
    () => [...new Set(inCategories.flatMap((e) => e.keywords ?? []))].sort((a, b) => a.localeCompare(b)),
    [inCategories],
  );
  // PO 2026-12-12: an entry matches when it has any selected keyword; nothing selected shows all.
  const visible =
    selectedKeywords.size === 0
      ? inCategories
      : inCategories.filter((e) => (e.keywords ?? []).some((k) => selectedKeywords.has(k)));

  function toggleKeyword(keyword: string) {
    setSelectedKeywords((prev) => {
      const next = new Set(prev);
      if (next.has(keyword)) next.delete(keyword);
      else next.add(keyword);
      return next;
    });
  }

  async function onAdopt(entry: LibraryManifestEntry) {
    await adoptEntry(entry);
    reloadCopies();
  }

  return (
    <main data-testid="library">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1>📚 {t('landing_feature_library')}</h1>
      <p data-testid="library-attribution">
        <small>
          {t('library_attribution_intro')}{' '}
          <a href={manifest.source} target="_blank" rel="noopener noreferrer">
            {t('library_attribution_source_link')}
          </a>
          {t('library_attribution_license', { license: LIBRARY_LICENSE })}{' '}
          <strong>{t('library_readonly')}</strong>
          {t('library_attribution_adopt_note')}
        </small>
      </p>

      <label>
        <input
          type="checkbox"
          data-testid="library-advanced-toggle"
          checked={showAdvanced}
          onChange={toggleAdvanced}
        />{' '}
        {t('library_show_advanced')}
      </label>

      {keywords.length > 0 && (
        <fieldset data-testid="library-keyword-filter">
          <legend>{t('library_keyword_filter_legend')}</legend>
          <small>{t('library_keyword_filter_hint')}</small>{' '}
          {keywords.map((k) => (
            <label key={k}>
              <input type="checkbox" value={k} checked={selectedKeywords.has(k)} onChange={() => toggleKeyword(k)} /> {k}
            </label>
          ))}{' '}
          <button
            type="button"
            data-testid="library-keyword-clear"
            disabled={selectedKeywords.size === 0}
            onClick={() => setSelectedKeywords(new Set())}
          >
            {t('library_keyword_clear')}
          </button>
        </fieldset>
      )}

      <ul data-testid="library-list">
        {visible.map((e) => {
          const adoptable = isAdoptableLibraryEntry(e);
          return (
            <li key={e.path} data-testid="library-item">
              <strong>{e.title}</strong> <small>[{e.artifactType}]</small>{' '}
              <span
                data-testid="library-badge"
                style={{ color: 'var(--color-impl-muted, #6b7f6b)' }}
                title={t('library_badge_title')}
              >
                📚 {t('library_readonly')}
              </span>{' '}
              <small>({e.category})</small>{' '}
              <LanguageNote language={e.language} compact />{' '}
              <WorkspaceStatus entry={e} copies={copies} />
              {!adoptable && (
                <>
                  <small
                    data-testid="library-unsupported"
                    style={{ color: 'var(--color-text-muted)' }}
                    title={t('library_unsupported_title')}
                  >
                    {t('library_unsupported_badge')}
                  </small>{' '}
                </>
              )}
              <button
                type="button"
                aria-label={t('library_adopt_aria', { title: e.title })}
                title={adoptable ? undefined : t('library_unsupported_title')}
                disabled={!adoptable || busyPath === e.path}
                onClick={() => void onAdopt(e)}
              >
                {busyPath === e.path ? '…' : `⭳ ${t('library_adopt_button')}`}
              </button>
            </li>
          );
        })}
      </ul>
      {visible.length === 0 && <p data-testid="library-empty">{t('library_empty')}</p>}
      {identityDialog}
    </main>
  );
}

function WorkspaceStatus({
  entry,
  copies,
}: {
  entry: LibraryManifestEntry;
  copies: Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>>;
}) {
  const { t } = useI18n();
  const status = libraryEntryStatus(entry, copies);
  if (status === 'none') return null;
  return (
    <>
      <small
        data-testid={`library-workspace-status-${entry.path}`}
        style={{ color: status === 'newer-than-copy' ? 'var(--color-warning, #a15c00)' : 'var(--color-text-muted)' }}
      >
        {t(status === 'newer-than-copy' ? 'library_status_newer' : 'library_status_in_workspace')}
      </small>{' '}
    </>
  );
}
