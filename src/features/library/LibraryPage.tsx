// BSI library browser: list read-only library artifacts, adopt into the workspace. Kinds TALOS
// cannot open yet (mapping collections, PO Q11) are listed as "not supported yet", never adopted.
// Adopting the same document again never adds a copy (ADR-0043).
// Search, filters (type, target group, norm, keyword) and order: ADR-0065, librarySearch.ts. An entry
// written in another language than the UI says so (ADR-0045). Entries already in the workspace say so, and whether the
// library version is newer than the copy (ADR-0046).
// Decision IDs: ADR-0005, ADR-0006, ADR-0010, ADR-0012, ADR-0039, ADR-0043, ADR-0045, ADR-0046, ADR-0065, ADR-0112.
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { LanguageNote } from '@/features/shared/LanguageNote';
import { Link } from 'react-router-dom';
import { LIBRARY_LICENSE, OTHER_LIBRARIES } from '@/config';
import {
  BSI,
  DEFAULT_LIBRARY_PUBLISHERS,
  getLibraryManifest,
  isAdoptableLibraryEntry,
  publisherOf,
  type LibraryManifestEntry,
} from '@/data/libraryLoader';
import { LibraryFilter } from './LibraryFilter';
import { facetValues, filterLibrary, remarksExcerpt, sortLibrary } from './librarySearch';
import { useLibraryRemarks } from './useLibraryRemarks';
import { useLibraryStore } from './store';
import { useLibraryAdopt } from './useLibraryAdopt';
import { useI18n } from '@/shared/i18n';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { libraryEntryStatus } from '@/models/publishedVersion';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import './library.css';

const LIBRARY_TYPES: OscalArtifactType[] = ['catalog', 'profile', 'componentDefinition', 'mappingCollection'];

const CATEGORY_LABEL: Partial<Record<string, string>> = {
  Anwenderkatalog: 'library_category_user_catalog',
  Quellkatalog: 'library_category_source_catalog',
  Profil: 'library_category_profile',
  Komponente: 'library_category_component',
  Mapping: 'library_category_mapping',
};

/** The workspace's documents of the library's types, reloadable after an adopt (ADR-0046). */
function useWorkspaceCopies(): [Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>>, () => void] {
  const [copies, setCopies] = useState<Partial<Record<OscalArtifactType, StoredArtifact<OscalArtifact>[]>>>({});
  // A read that finishes after the page is gone is dropped (it threw after test teardown, CI flake).
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const reload = useCallback(() => {
    void Promise.all(LIBRARY_TYPES.map((type) => ArtifactRepository.forType<OscalArtifact>(type).getAll())).then((lists) => {
      if (mounted.current) setCopies(Object.fromEntries(LIBRARY_TYPES.map((type, i) => [type, lists[i]])));
    });
  }, []);
  useEffect(reload, [reload]);
  return [copies, reload];
}

export function LibraryPage() {
  const { t } = useI18n();
  // ADR-0043: adopting a document that is already loaded asks (other version) or just says so.
  const { adoptEntry, dialog: identityDialog } = useLibraryAdopt();
  const [copies, reloadCopies] = useWorkspaceCopies();
  const { items, categories, publishers, busyPath, setCategories, setPublishers } = useLibraryStore();
  const manifest = getLibraryManifest();
  const { remarks, failed: remarksFailed } = useLibraryRemarks();
  const [query, setQuery] = useState('');
  const [keywords, setKeywords] = useState<ReadonlySet<string>>(new Set());
  const [targetGroups, setTargetGroups] = useState<ReadonlySet<string>>(new Set());
  const [norms, setNorms] = useState<ReadonlySet<string>>(new Set());
  const sorted = useMemo(() => sortLibrary(items), [items]);
  const { visible, otherTypes, otherPublishers } = filterLibrary(sorted, { query, publishers, categories, keywords, targetGroups, norms }, remarks);
  const searching = query.trim() !== '' || keywords.size + targetGroups.size + norms.size > 0;
  const shows = (publisher: string) => publishers.size === 0 || publishers.has(publisher);
  const categoryLabel = (category: string) => {
    const key = CATEGORY_LABEL[category];
    return key ? t(key) : category;
  };

  async function onAdopt(entry: LibraryManifestEntry) {
    await adoptEntry(entry);
    reloadCopies();
  }

  return (
    <main data-testid="library">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="library" /> {t('landing_feature_library')}</h1>
      <p data-testid="library-attribution">
        <small>
          {shows(BSI) && <Attribution name={t('library_attribution_bsi')} source={manifest.source} license={LIBRARY_LICENSE} />}
          {Object.values(OTHER_LIBRARIES).map((l) => shows(l.publisher) && <Attribution key={l.publisher} name={t(`library_publisher_${l.publisher}`)} source={l.source} license={l.license} />)}
          {t('library_attribution_contents')}{' '}
          <strong>{t('library_readonly')}</strong>
          {t('library_attribution_adopt_note')}
        </small>
      </p>

      <Field label={t('library_search_label')} className="library-search">
        <input
          type="search"
          data-testid="library-search"
          placeholder={t('library_search_placeholder')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Field>
      {remarksFailed && <p data-testid="library-remarks-failed">{t('library_remarks_failed')}</p>}
      <div className="library-filters">
        <LibraryFilter
          name="publisher"
          label={t('library_publisher_filter_label')}
          values={facetValues(items, (e) => [publisherOf(e)])}
          labelOf={(p) => t(`library_publisher_${p}`)}
          selected={publishers}
          onChange={setPublishers}
        />
        <LibraryFilter
          name="type"
          label={t('library_type_filter_label')}
          values={facetValues(items, (e) => [e.category])}
          labelOf={categoryLabel}
          selected={categories}
          onChange={setCategories}
        />
        <LibraryFilter
          name="target-group"
          label={t('library_target_group_filter_label')}
          values={facetValues(items, (e) => e.targetGroups)}
          selected={targetGroups}
          onChange={setTargetGroups}
        />
        <LibraryFilter
          name="norm"
          label={t('library_norm_filter_label')}
          values={facetValues(items, (e) => e.norms)}
          selected={norms}
          onChange={setNorms}
        />
        <LibraryFilter
          name="keyword"
          label={t('library_keyword_filter_label')}
          values={facetValues(items, (e) => e.keywords)}
          selected={keywords}
          onChange={setKeywords}
        />
      </div>

      {otherTypes > 0 && (searching || publishers !== DEFAULT_LIBRARY_PUBLISHERS) && (
        <p data-testid="library-other-types" role="status">
          {t('library_other_types', { count: otherTypes })}{' '}
          <button type="button" onClick={() => setCategories(new Set())}>
            {t('library_other_types_show')}
          </button>
        </p>
      )}

      {otherPublishers > 0 && searching && (
        <p data-testid="library-other-publishers" role="status">
          {t('library_other_publishers', { count: otherPublishers })}{' '}
          <button type="button" onClick={() => setPublishers(new Set())}>
            {t('library_other_publishers_show')}
          </button>
        </p>
      )}

      <ul data-testid="library-list">
        {visible.map((e) => {
          const adoptable = isAdoptableLibraryEntry(e);
          const excerpt = remarksExcerpt(e, remarks[e.path], query);
          return (
            <li key={e.path} data-testid="library-item" data-artifact-type={e.artifactType}>
              <div className="library-entry">
                <strong>{e.title}</strong> <small>[{e.artifactType}]</small> <small>({categoryLabel(e.category)})</small> {e.publisher && <small data-testid="library-publisher">{t(`library_publisher_${e.publisher}`)}</small>}{' '}
                <LanguageNote language={e.language} compact /> <WorkspaceStatus entry={e} copies={copies} />
                {!adoptable && (
                  <small
                    data-testid="library-unsupported"
                    style={{ color: 'var(--color-text-muted)' }}
                    title={t('library_unsupported_title')}
                  >
                    {t('library_unsupported_badge')}
                  </small>
                )}
                {!!e.usedBy && <small> · {e.usedBy === 1 ? t('library_used_by_one') : t('library_used_by', { count: e.usedBy })}</small>}
                {e.documentTitle && (
                  <div data-testid="library-official-title">
                    <small>{e.documentTitle}</small>
                  </div>
                )}
                {excerpt && (
                  <div data-testid="library-excerpt">
                    <small>
                      {t('library_excerpt_label')} {excerpt}
                    </small>
                  </div>
                )}
              </div>
              <button
                type="button"
                aria-label={t('library_adopt_aria', { title: e.title })}
                title={adoptable ? undefined : t('library_unsupported_title')}
                disabled={!adoptable || busyPath === e.path}
                onClick={() => void onAdopt(e)}
              >
                {busyPath === e.path ? (
                      '…'
                    ) : (
                      <>
                        <Icon name="download" /> {t('library_adopt_button')}
                      </>
                    )}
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

/** Whose documents these are, where they come from and under which license; both licenses ask for it. */
function Attribution({ name, source, license }: { name: string; source: string; license: string }) {
  const { t } = useI18n();
  return (
    <>
      {name} —{' '}
      <a href={source} target="_blank" rel="noopener noreferrer">
        {t('library_attribution_source_link')}
      </a>
      {t('library_attribution_license', { license })}{' '}
    </>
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
