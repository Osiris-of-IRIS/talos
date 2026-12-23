// Profile read page (ADR-0047 §1/§6): Metadata · Imports · Groups · Modify · Back-Matter.
// An unresolved import offers "Resolve…" (ADR-0054 §2); the choice is saved into the profile.
// Decision IDs: ADR-0003, ADR-0009, ADR-0032, ADR-0038, ADR-0047, ADR-0054 (feature CTRL-001).
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ControlRef } from '@/features/shared/ControlRef';
import { useWorkspaceCatalogs } from '@/features/shared/useWorkspaceCatalogs';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import {
  resolveProfileImportSource,
  resolveProfileImportControls,
  resolveProfileEffectiveControls,
  unresolvedProfileImportHrefs,
  wouldCreateProfileCycle,
} from '@/data/profileImportResolution';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { controlMatchesSearch } from '@/models/controlDisplay';
import { uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { StarchartLink } from '@/features/starchart/StarchartLink';
import { useI18n } from '@/shared/i18n';
import type { StoredArtifact } from '@/data/db';
import type { Profile } from '@/models/profile';
import type { Catalog } from '@/models/catalog';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import { saveResolvedReference, type ReferenceBinder } from '@/features/shared/references/binding';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { ProfileGroupsTab } from './ProfileGroupsTab';
import { ProfileModifyTab } from './ProfileModifyTab';

interface ImportsProps {
  profile: Profile;
  workspaceCatalogs: StoredArtifact<Catalog>[];
  workspaceProfiles: StoredArtifact<Profile>[];
  /** Library path of this profile (base for BSI's relative rlinks, ADR-0054). */
  baseLibraryPath?: string;
  /** Resolve import `index` with `bind` and save (ADR-0054 §3). */
  onBindImport: (index: number, bind: ReferenceBinder) => Promise<void>;
  /** Stored record uuid of this profile (cycle guard). */
  profileUuid: string;
}

function ProfileImportsView({ profile, workspaceCatalogs, workspaceProfiles, baseLibraryPath, onBindImport, profileUuid }: ImportsProps) {
  // Same compliance gate as the editor's import picker (ADR-0040 G2).
  const importGate = useInputGate([...workspaceCatalogs, ...workspaceProfiles], 'profile-import');
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  const imports = profile.imports;
  if (imports.length === 0) return <EmptyTab>{t('profile_imports_none')}</EmptyTab>;
  return (
    <>
      {importGate.notice}
      <Field label={t('control_checklist_filter_label')}>
        <input
          type="search"
          aria-label={t('control_checklist_filter_aria')}
          data-testid="profile-detail-control-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </Field>
      {imports.map((imp, i) => {
        const resolved = resolveProfileImportSource(
          imp,
          profile.backMatter,
          workspaceCatalogs,
          workspaceProfiles,
          baseLibraryPath,
        );
        // Resolves both catalog- and profile-sourced imports (recursively, T-206) — not just
        // catalog sources like the old `catalogControlsByUuid`-only lookup did.
        const importResolution = resolveProfileImportControls(
          imp,
          profile,
          workspaceCatalogs,
          workspaceProfiles,
        );
        const includeIds = imp.includeControls?.[0]?.withIds ?? [];
        const excludeIds = imp.excludeControls?.[0]?.withIds ?? [];
        // The full resolved set for an includeAll import (T-513) — previously nothing was shown
        // here at all, only the "All controls" mode label.
        const effectiveEntries = uniqueCatalogControlEntries(importResolution.controlsById).filter(
          ([id, c]) => controlMatchesSearch(id, c, filter),
        );
        return (
          <section
            key={`${imp.href}-${i}`}
            className="collapsible-section"
            data-testid="profile-detail-import"
          >
            <h3>
              {resolved ? (
                <>
                  <Icon name={resolved.type === 'catalog' ? 'catalog' : 'profile'} />{' '}
                  <Link
                    to={
                      resolved.type === 'catalog'
                        ? `/catalogs/${resolved.item.uuid}`
                        : `/profiles/${resolved.item.uuid}`
                    }
                  >
                    {resolved.item.artifact.metadata.title}
                  </Link>
                </>
              ) : (
                <>
                  <span data-testid="profile-detail-import-unresolved">
                    <Icon name="warning" /> {t('profile_imports_unresolved')}
                  </span>{' '}
                  <ResolveReferenceButton
                    testId="profile-detail-import-resolve"
                    href={imp.href}
                    backMatter={profile.backMatter}
                    baseLibraryPath={baseLibraryPath}
                    targetTypes={['catalog', 'profile']}
                    onBind={(bind) => onBindImport(i, bind)}
                    exclude={(r) => r.type === 'profile' && wouldCreateProfileCycle(profileUuid, r.uuid, workspaceProfiles)}
                    admit={async (r) => {
                      if (r.type === 'profile' && wouldCreateProfileCycle(profileUuid, r.uuid, workspaceProfiles)) {
                        return t('profile_imports_cycle_error');
                      }
                      return (await importGate.admit(r)) ? true : t('resolve_ref_blocked');
                    }}
                  />
                </>
              )}
            </h3>
            <div>
              {imp.includeAll ? t('profile_imports_mode_all') : t('profile_imports_mode_by_id')}
              {imp.includeAll && (
                <ul data-testid="profile-detail-effective-controls">
                  {effectiveEntries.map(([id, c]) => (
                    <li key={id} data-testid="profile-detail-include-control">
                      <ControlDisplay control={c} full />
                    </li>
                  ))}
                  {effectiveEntries.length === 0 && (
                    <li data-testid="profile-detail-controls-empty">
                      {t('control_checklist_empty')}
                    </li>
                  )}
                </ul>
              )}
              {!imp.includeAll && includeIds.length > 0 && (
                <>
                  {': '}
                  {includeIds
                    .filter((id) =>
                      controlMatchesSearch(id, importResolution.sourceControlsById.get(id), filter),
                    )
                    .map((id) => {
                      const c = importResolution.sourceControlsById.get(id);
                      return (
                        <span key={id} data-testid="profile-detail-include-control">
                          {c ? (
                            <ControlDisplay control={c} full />
                          ) : (
                            <code>
                              <ControlRef reference={id} />
                            </code>
                          )}{' '}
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
                  .filter((id) =>
                    controlMatchesSearch(id, importResolution.sourceControlsById.get(id), filter),
                  )
                  .map((id) => {
                    const c = importResolution.sourceControlsById.get(id);
                    return (
                      <span key={id} data-testid="profile-detail-exclude-control">
                        {c ? (
                          <ControlDisplay control={c} full />
                        ) : (
                          <code>
                            <ControlRef reference={id} />
                          </code>
                        )}{' '}
                      </span>
                    );
                  })}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

export function ProfileDetailPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { record, reload } = useArtifactRecord<Profile>('profile', uuid);
  const [refreshKey, setRefreshKey] = useState(0);
  const workspaceCatalogs = useWorkspaceCatalogs(refreshKey);
  const workspaceProfiles = useWorkspaceProfiles(refreshKey);
  const resolution = useMemo(
    () =>
      record
        ? resolveProfileEffectiveControls(record.artifact, workspaceCatalogs, workspaceProfiles)
        : undefined,
    [record, workspaceCatalogs, workspaceProfiles],
  );

  if (record === undefined) return <main>{t('common_loading')}</main>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/profiles"
        listLabel={t('landing_feature_profiles')}
        message={t('profile_not_found')}
        testId="profile-not-found"
      />
    );
  }

  const profile = record.artifact;
  const baseLibraryPath = record.identity?.libraryPath;
  const unresolvedCount = unresolvedProfileImportHrefs(
    profile.imports,
    profile.backMatter,
    workspaceCatalogs,
    workspaceProfiles,
    baseLibraryPath,
  ).length;
  async function bindImport(index: number, bind: ReferenceBinder) {
    await saveResolvedReference(record!, (draft) => {
      draft.imports[index]!.href = bind(draft);
    });
    setRefreshKey((k) => k + 1);
    await reload();
  }
  const controlsById = resolution?.controlsById ?? new Map();

  return (
    <ArtifactPage
      type="profile"
      record={record}
      testId="profile-detail"
      listPath="/profiles"
      listLabel={t('landing_feature_profiles')}
      editPath={`/profiles/${record.uuid}/edit`}
      editTestId="profile-edit"
      onUpdated={reload}
      actions={controlsById.size > 0 && <StarchartLink documents={[record.uuid]} from={profile.metadata.title} />}
      banner={
        unresolvedCount > 0 && (
          <p
            role="status"
            data-testid="profile-detail-unresolved-banner"
            className="artifact-warning"
          >
            <Icon name="warning" /> {t('profile_imports_unresolved_detail_banner', { count: unresolvedCount })}
            {record.origin !== 'library' && (
              <>
                {' '}
                <Link to={`/profiles/${record.uuid}/edit?tab=imports`}><Icon name="edit" /> {t('common_edit')}</Link>
              </>
            )}
          </p>
        )
      }
      tabs={[
        {
          id: 'imports',
          label: t('tab_imports'),
          count: profile.imports.length,
          render: () => (
            <ProfileImportsView
              profile={profile}
              workspaceCatalogs={workspaceCatalogs}
              workspaceProfiles={workspaceProfiles}
              baseLibraryPath={baseLibraryPath}
              onBindImport={bindImport}
              profileUuid={record.uuid}
            />
          ),
        },
        {
          id: 'grouping',
          label: t('tab_groups'),
          count: profile.merge?.custom?.groups?.length ?? 0,
          render: () => <ProfileGroupsTab profile={profile} controlsById={controlsById} />,
        },
        {
          id: 'modify',
          label: t('tab_modify'),
          count:
            (profile.modify?.setParameters?.length ?? 0) + (profile.modify?.alters?.length ?? 0),
          render: () => (
            <ProfileModifyTab
              profile={profile}
              resolution={resolution ?? resolveProfileEffectiveControls(profile, [], [])}
            />
          ),
        },
      ]}
    />
  );
}
