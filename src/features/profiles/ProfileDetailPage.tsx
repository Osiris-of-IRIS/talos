// Profile detail (read view). Decision IDs: ADR-0003, ADR-0009, ADR-0032, ADR-0038 (feature CTRL-001).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { MarkupView } from '@/shared/MarkupView';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ControlRef } from '@/features/shared/ControlRef';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { resolveProfileImportSource, resolveProfileImportControls, unresolvedProfileImportHrefs } from '@/data/profileImportResolution';
import { controlMatchesSearch } from '@/models/controlDisplay';
import { useI18n } from '@/shared/i18n';
import { useExportDownload } from '@/features/shared/compliance/useExportDownload';
import { useRecordCompliance } from '@/features/shared/compliance/useCompliance';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { LanguageNote } from '@/features/shared/LanguageNote';
import { PublishedVersionNote } from '@/features/shared/identity/PublishedVersionNote';
import { DocumentIdentity } from '@/features/shared/identity/DocumentIdentity';
import { getDocumentLanguage } from '@/models/documentProps';
import type { StoredArtifact } from '@/data/db';
import type { Profile } from '@/models/profile';

export function ProfileDetailPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const [record, setRecord] = useState<StoredArtifact<Profile> | null | undefined>(undefined);
  // bumped after "update from the library" (ADR-0046) to show the updated content
  const [reloadKey, setReloadKey] = useState(0);
  // Validate on export + compliance status (ADR-0040).
  const { requestDownload, dialog: exportDialog } = useExportDownload();
  const compliance = useRecordCompliance(record);
  const [filter, setFilter] = useState('');
  const workspaceCatalogs = useWorkspaceCatalogs();
  const workspaceProfiles = useWorkspaceProfiles();


  useEffect(() => {
    let active = true;
    void ArtifactRepository.forType<Profile>('profile')
      .get(uuid)
      .then((r) => {
        if (active) setRecord(r ?? null);
      });
    return () => {
      active = false;
    };
  }, [uuid, reloadKey]);

  if (record === undefined) return <main>{t('common_loading')}</main>;
  if (record === null) {
    return (
      <main>
        <p>
          <Link to="/profiles">← {t('landing_feature_profiles')}</Link>
        </p>
        <p role="alert" data-testid="profile-not-found">
          {t('profile_not_found')}
        </p>
      </main>
    );
  }

  const profile = record.artifact;
  const imports = profile.imports;
  const unresolvedCount = unresolvedProfileImportHrefs(imports, profile.backMatter, workspaceCatalogs, workspaceProfiles).length;
  const setParameters = profile.modify?.setParameters ?? [];

  return (
    <main data-testid="profile-detail">
      <p>
        <Link to="/profiles">← {t('landing_feature_profiles')}</Link>
      </p>
      <h1>
        📑 <MarkupView value={profile.metadata.title} label={t('profile_field_title')} />
      </h1>
      <p>
        <small>
          uuid {record.uuid} · v{profile.metadata.version} · OSCAL {profile.metadata.oscalVersion} · {record.origin}
        </small>
      </p>
      {record.origin !== 'library' && (
        <Link to={`/profiles/${record.uuid}/edit`} data-testid="profile-edit">
          ✎ {t('common_edit')}
        </Link>
      )}{' '}
      <button type="button" data-testid="download-artifact" onClick={() => void requestDownload(record)}>
        ⭳ {t('common_download')}
      </button>{' '}
      <ComplianceBadge report={compliance} title={record.artifact.metadata.title} />
      <LanguageNote language={getDocumentLanguage(record.artifact.metadata.props)} />
      <DocumentIdentity artifact={record.artifact} />
      <PublishedVersionNote type="profile" record={record} onUpdated={() => setReloadKey((k) => k + 1)} />
      {exportDialog}
      {unresolvedCount > 0 && (
        <p role="status" data-testid="profile-detail-unresolved-banner" style={{ color: 'var(--color-warning, #a15c00)' }}>
          ⚠️ {t('profile_imports_unresolved_detail_banner', { count: unresolvedCount })}
          {record.origin !== 'library' && (
            <>
              {' '}
              <Link to={`/profiles/${record.uuid}/edit`}>✎ {t('common_edit')}</Link>
            </>
          )}
        </p>
      )}
      <h2>{t('profile_imports_heading', { count: imports.length })}</h2>
      <label>
        {t('control_checklist_filter_label')}
        <input
          type="search"
          aria-label={t('control_checklist_filter_aria')}
          data-testid="profile-detail-control-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      {imports.map((imp, i) => {
        const resolved = resolveProfileImportSource(imp, profile.backMatter, workspaceCatalogs, workspaceProfiles);
        // Resolves both catalog- and profile-sourced imports (recursively, T-206) — not just
        // catalog sources like the old `catalogControlsByUuid`-only lookup did.
        const importResolution = resolveProfileImportControls(imp, profile, workspaceCatalogs, workspaceProfiles);
        const includeIds = imp.includeControls?.[0]?.withIds ?? [];
        const excludeIds = imp.excludeControls?.[0]?.withIds ?? [];
        // The full resolved set for an includeAll import (T-513) — previously nothing was shown
        // here at all, only the "All controls" mode label.
        const effectiveEntries = [...importResolution.controlsById.entries()].filter(([id, c]) =>
          controlMatchesSearch(id, c, filter),
        );
        return (
          <section key={`${imp.href}-${i}`} className="collapsible-section" data-testid="profile-detail-import">
            <h3>
              {resolved ? (
                <>
                  {resolved.type === 'catalog' ? '📘' : '📑'}{' '}
                  <Link to={resolved.type === 'catalog' ? '/catalogs' : `/profiles/${resolved.item.uuid}`}>
                    {resolved.item.artifact.metadata.title}
                  </Link>
                </>
              ) : (
                <span data-testid="profile-detail-import-unresolved">⚠️ {t('profile_imports_unresolved')}</span>
              )}
            </h3>
            <div>
              {imp.includeAll ? t('profile_imports_mode_all') : t('profile_imports_mode_by_id')}
              {imp.includeAll && (
                <ul data-testid="profile-detail-effective-controls">
                  {effectiveEntries.map(([id, c]) => (
                    <li key={id} data-testid="profile-detail-include-control">
                      <ControlDisplay control={c} />
                    </li>
                  ))}
                  {effectiveEntries.length === 0 && (
                    <li data-testid="profile-detail-controls-empty">{t('control_checklist_empty')}</li>
                  )}
                </ul>
              )}
              {!imp.includeAll && includeIds.length > 0 && (
                <>
                  {': '}
                  {includeIds
                    .filter((id) => controlMatchesSearch(id, importResolution.sourceControlsById.get(id), filter))
                    .map((id) => {
                      const c = importResolution.sourceControlsById.get(id);
                      return (
                        <span key={id} data-testid="profile-detail-include-control">
                          {c ? <ControlDisplay control={c} /> : <code><ControlRef reference={id} /></code>}{' '}
                        </span>
                      );
                    })}
                </>
              )}
            </div>
            {excludeIds.length > 0 && (
              <div>
                {t('profile_imports_exclude_toggle')}
                {': '}
                {excludeIds
                  .filter((id) => controlMatchesSearch(id, importResolution.sourceControlsById.get(id), filter))
                  .map((id) => {
                    const c = importResolution.sourceControlsById.get(id);
                    return (
                      <span key={id} data-testid="profile-detail-exclude-control">
                        {c ? <ControlDisplay control={c} /> : <code><ControlRef reference={id} /></code>}{' '}
                      </span>
                    );
                  })}
              </div>
            )}
          </section>
        );
      })}
      {setParameters.length > 0 && (
        <>
          <h2>{t('profile_set_parameters_heading', { count: setParameters.length })}</h2>
          <ul data-testid="profile-detail-set-parameters">
            {setParameters.map((sp, i) => (
              // Index, not paramId — modify.set-parameters has no id field, and paramId is not
              // guaranteed unique (e.g. two blank entries mid-edit) so keying by it can collide.
              <li key={i}>
                λ <code>{sp.paramId}</code> = {(sp.values ?? []).join(', ') || '—'}
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
