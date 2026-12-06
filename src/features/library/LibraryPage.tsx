// BSI library browser: list read-only library artifacts, adopt into the workspace. Kinds TALOS
// cannot open yet (mapping collections, PO Q11) are listed as "not supported yet", never adopted.
// Adopting the same document again never adds a copy (ADR-0043).
// Decision IDs: ADR-0005, ADR-0006, ADR-0010, ADR-0012, ADR-0039, ADR-0043.
import { useImportComplianceWarning } from '@/features/shared/compliance/useCompliance';
import { Link } from 'react-router-dom';
import { LIBRARY_LICENSE } from '@/config';
import {
  DEFAULT_LIBRARY_CATEGORIES,
  getLibraryManifest,
  isAdoptableLibraryEntry,
  type LibraryManifestEntry,
} from '@/data/libraryLoader';
import { useLibraryStore } from './store';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { formatUpstreamProblem } from '@/shared/upstreamMessages';
import { formatImportWarnings, importErrorMessage } from '@/shared/importMessages';
import { identityOutcomeToast } from '@/shared/identityMessages';
import { useIdentityResolver } from '@/features/shared/identity/useIdentityResolver';

export function LibraryPage() {
  const { t } = useI18n();
  const { showToast } = useToast();
  const warnImportCompliance = useImportComplianceWarning();
  // ADR-0043: adopting a document that is already loaded asks (other version) or just says so.
  const { resolve: resolveIdentity, dialog: identityDialog } = useIdentityResolver();
  const { items, showAdvanced, busyPath, toggleAdvanced, adopt } = useLibraryStore();
  const manifest = getLibraryManifest();
  const visible = items.filter((e) => showAdvanced || DEFAULT_LIBRARY_CATEGORIES.has(e.category));

  async function onAdopt(entry: LibraryManifestEntry) {
    await adopt(entry, resolveIdentity);
    const { error, errorCause, warning, warningProblem, versionWarnings, adoptedTitle, adoptedRef, identityResult } =
      useLibraryStore.getState();
    if (error) {
      showToast(importErrorMessage(t, errorCause ?? new Error(error)), 'error');
      return;
    }
    if (warningProblem) showToast(formatUpstreamProblem(t, warningProblem, true), 'warning');
    else if (warning) showToast(warning, 'warning');
    // ADR-0007: same version policy and wording as a file upload.
    if (versionWarnings.length > 0) showToast(formatImportWarnings(t, versionWarnings), 'warning');
    if (adoptedTitle) showToast(t('library_adopted_status', { title: adoptedTitle }), 'success');
    const identityToast = identityResult && identityOutcomeToast(t, identityResult);
    if (identityToast) showToast(identityToast.text, identityToast.level);
    // Upstream content that fails the OSCAL schema (e.g. BSI Lieferkettensicherheit) is adopted and
    // flagged, never rejected (ADR-0040).
    if (adoptedRef) await warnImportCompliance(adoptedRef.type, adoptedRef.uuid);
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
