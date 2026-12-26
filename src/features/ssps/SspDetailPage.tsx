// SSP read page (ADR-0047): Metadata · Import profile · System characteristics · System implementation ·
// Control implementation · Back-Matter. Decision IDs: ADR-0003, ADR-0009, ADR-0008, ADR-0016, ADR-0023,
// ADR-0028, ADR-0047, ADR-0055, ADR-0063, ADR-0078, ADR-0097, ADR-0098, ADR-0108, ADR-0109 (feature IMPL-002).
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MarkupView } from '@/shared/MarkupView';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { useI18n } from '@/shared/i18n';
import { useWorkspaceComponentDefinitions } from '@/features/shared/useWorkspaceComponentDefinitions';
import { componentStaleness } from './componentImport';
import { getStatementName } from '@/models/readableId';
import { getImplementationStatus, getImplementationStatusRemarks, lacksReason } from '@/models/implementationStatus';
import { ComponentDefinitionReferences } from './ComponentDefinitionReferences';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { Statement } from '@/features/shared/Statement';
import { ControlRef } from '@/features/shared/ControlRef';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { RequirementStateBadge } from '@/features/shared/RequirementStateBadge';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { viewerHref } from '@/config';
import type { Control } from '@/models/control';
import type { ByComponent, SspImplementedRequirement, SystemCharacteristics, SystemSecurityPlan } from '@/models/ssp';
import { useWorkspaceProfiles } from '@/features/shared/useWorkspaceProfiles';
import { resolveSspImportProfile } from '@/data/talosRules';
import { HeaderAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { saveResolvedReference, type ReferenceBinder } from '@/features/shared/references/binding';
import { MissingLibraryCatalogs } from '@/features/shared/references/MissingLibraryCatalogs';
import { StatusLabel } from '@/shared/StatusLabel';
import type { StoredArtifact } from '@/data/db';
import { Icon } from '@/shared/icon/Icon';
import { MissingControls } from './MissingControls';
import { AttributeFilterBar } from '@/features/shared/controlFilter/AttributeFilterBar';
import { catalogControlsPath } from '@/features/shared/controlFilter/catalogControlsPath';
import { useAttributeFilter } from '@/features/shared/controlFilter/useAttributeFilter';
import { activeAttributes, filterByAttributes } from '@/models/controlAttributes';
import type { Metadata } from '@/models/oscalBase';
import { suggestsImplemented } from '@/data/responsiblePlaces';
import { ResponsibleView } from '@/features/shared/responsible/ResponsibleField';
import { categoryDecisions } from '@/models/categoryDecisions';
import { CategoryDecisions } from './CategoryDecisions';
import { controlsOutside } from './controlsOutside';
import { filterStatusOf } from './filterStatus';
import { SaveExcelOfPage } from './excel/SaveExcel';
import { SspStatePanel } from './SspStatePanel';
import { StatusFilter } from './StatusFilter';
import { useSspState } from './useSspState';
import { useStatusFilter } from './useStatusFilter';

/** The SSP's baseline; anything but a stored or external profile offers "Resolve…" (ADR-0054 §2). */
function ImportProfileView({ record, onBind }: { record: StoredArtifact<SystemSecurityPlan>; onBind: (bind: ReferenceBinder) => Promise<void> }) {
  const { t } = useI18n();
  const [refreshKey, setRefreshKey] = useState(0);
  const workspaceProfiles = useWorkspaceProfiles(refreshKey);
  // Same compliance gate as the editor's baseline picker (ADR-0040).
  const profileGate = useInputGate(workspaceProfiles, 'ssp-import-profile');
  const ssp = record.artifact;
  const href = ssp.importProfile?.href ?? '';
  const resolution = resolveSspImportProfile(ssp.importProfile, ssp.backMatter, workspaceProfiles);
  const resolve = resolution.status !== 'workspace' && resolution.status !== 'external' && (
    <ResolveReferenceButton
      testId="ssp-import-profile-resolve"
      href={href}
      backMatter={ssp.backMatter}
      baseLibraryPath={record.identity?.libraryPath}
      targetTypes={['profile']}
      admit={async (r) => ((await profileGate.admit(r)) ? true : t('resolve_ref_blocked'))}
      onBind={async (bind) => {
        await onBind(bind);
        setRefreshKey((k) => k + 1);
      }}
    />
  );
  if (!href.trim()) {
    return (
      <EmptyTab>
        {t('ssp_import_profile_unresolved')} {resolve}
        {profileGate.notice}
      </EmptyTab>
    );
  }
  return (
    <section data-testid="ssp-import-profile-view">
      {profileGate.notice}
      <p>
        {t('ssp_imports_profile')} <code>{href}</code>
      </p>
      {resolution.status === 'workspace' && (
        <p data-testid="ssp-import-profile-resolved">
          ✓ <Icon name="profile" />{' '}
          <Link to={`/profiles/${resolution.profile.uuid}`}>
            {resolution.profile.artifact.metadata.title}
          </Link>
        </p>
      )}
      {resolution.status === 'external' && (
        <p data-testid="ssp-import-profile-external">{t('ssp_import_profile_external')}</p>
      )}
      {resolution.status === 'library' && (
        <p data-testid="ssp-import-profile-library" className="artifact-warning">
          <Icon name="warning" /> {t('ssp_import_profile_library', { title: resolution.entry.title })} {resolve}
        </p>
      )}
      {resolution.status === 'ambiguous' && (
        <p data-testid="ssp-import-profile-ambiguous" className="artifact-warning">
          <Icon name="warning" /> {t('ssp_import_profile_ambiguous')} {resolve}
        </p>
      )}
      {resolution.status === 'unresolved' && (
        <p data-testid="ssp-import-profile-unresolved" className="artifact-warning">
          <Icon name="warning" /> {t('ssp_import_profile_unresolved')} {resolve}
        </p>
      )}
    </section>
  );
}

/** The level, and OSCAL's impact on each goal when the SSP says it (ADR-0110 §7). */
function ProtectionNeed({ sc }: { sc: SystemCharacteristics | undefined }) {
  const { t } = useI18n();
  const impact = sc?.securityImpactLevel;
  const goals = [
    ['confidentiality', impact?.securityObjectiveConfidentiality],
    ['integrity', impact?.securityObjectiveIntegrity],
    ['availability', impact?.securityObjectiveAvailability],
  ].flatMap(([goal, level]) => (level ? [`${t(`attribute_${goal}`)}: ${level}`] : []));
  const text = [sc?.securitySensitivityLevel, goals.length > 0 && `(${goals.join(', ')})`].filter(Boolean).join(' ');
  return text ? <p data-testid="ssp-need">{t('ssp_need', { level: text })}</p> : null;
}

function CharacteristicsView({ ssp, sspUuid, onChanged }: { ssp: SystemSecurityPlan; sspUuid: string; onChanged: () => void }) {
  const { t } = useI18n();
  return (
    <section data-testid="ssp-section-characteristics">
      <p data-testid="ssp-system-name">
        <strong>{ssp.systemCharacteristics?.systemName}</strong>
      </p>
      <MarkupView
        value={ssp.systemCharacteristics?.description}
        multiline
        label={t('common_description')}
      />
      <ResponsibleView metadata={ssp.metadata} value={ssp.systemCharacteristics?.responsibleParties} testId="ssp-responsible" />
      <ProtectionNeed sc={ssp.systemCharacteristics} />
      <p>
        <small>
          {t('ssp_imports_profile')} <code>{ssp.importProfile?.href}</code>
        </small>
      </p>
      <CategoryDecisions sspUuid={sspUuid} decisions={categoryDecisions(ssp.systemCharacteristics?.props)} onChanged={onChanged} />
    </section>
  );
}

function ImplementationView({
  record,
  onChanged,
}: {
  record: StoredArtifact<SystemSecurityPlan>;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const ssp = record.artifact;
  const [refreshKey, setRefreshKey] = useState(0);
  const workspaceComponentDefs = useWorkspaceComponentDefinitions(refreshKey);
  // Same compliance gate as the editor's component import (ADR-0040, G2).
  const cdGate = useInputGate(workspaceComponentDefs, 'ssp-component-import');
  // Components start collapsed (supervisor note: SSPs can be large).
  const componentsExpanded = useExpandedSet();
  const components = ssp.systemImplementation?.components ?? [];
  const inventoryItems = ssp.systemImplementation?.inventoryItems ?? [];
  if (components.length === 0 && inventoryItems.length === 0)
    return <EmptyTab>{t('ssp_implementation_none')}</EmptyTab>;
  return (
    <section data-testid="ssp-section-implementation">
      {cdGate.notice}
      <ComponentDefinitionReferences
        ssp={ssp}
        componentDefinitions={workspaceComponentDefs}
        onImported={() => setRefreshKey((k) => k + 1)}
        admit={async (r) => ((await cdGate.admit(r)) ? true : t('resolve_ref_blocked'))}
        onBind={async (mutate) => {
          await saveResolvedReference(record, mutate);
          onChanged();
        }}
      />
      {components.map((c) => {
        const isOpen = componentsExpanded.isExpanded(c.uuid);
        const staleness = componentStaleness(c, workspaceComponentDefs, ssp.backMatter);
        return (
          <div key={c.uuid} className="collapsible-section" data-testid="ssp-component">
            <button
              type="button"
              className="collapsible-toggle"
              data-testid="ssp-component-summary"
              aria-expanded={isOpen}
              onClick={() => componentsExpanded.toggle(c.uuid)}
            >
              {isOpen ? '▾' : '▸'} {c.title} <small>[{c.type}]</small>
              {staleness === 'stale' && (
                <span data-testid="ssp-component-stale-badge" title={t('si_stale_title')}>
                  Δ {t('si_stale_label')}
                </span>
              )}
              {staleness === 'missing' && (
                <span data-testid="ssp-component-stale-badge" title={t('si_missing_title')}>
                  Δ {t('si_missing_label')}
                </span>
              )}
            </button>
            {isOpen && (
              <div className="collapsible-body" data-testid="ssp-component-body">
                <MarkupView value={c.description} multiline label={t('common_description')} />
                <p>
                  <small>
                    {t('sc_status_label')}: {c.status.state}
                  </small>
                </p>
                <ResponsibleView metadata={ssp.metadata} value={c.responsibleRoles} testId="ssp-component-responsible" />
              </div>
            )}
          </div>
        );
      })}
      {inventoryItems.length > 0 && (
        <section data-testid="ssp-section-inventory">
          <h3>{t('ssp_inventory_items_heading', { count: inventoryItems.length })}</h3>
          <ul data-testid="ssp-inventory-items">
            {inventoryItems.map((item) => {
              const assetId = item.props?.find((p) => p.name === 'asset-id')?.value;
              const assetType = item.props?.find((p) => p.name === 'asset-type')?.value;
              return (
                <li key={item.uuid} data-testid="ssp-inventory-item">
                  <MarkupView value={item.description} label={t('common_description')} />
                  {assetId && (
                    <>
                      {' — '}
                      <small>
                        {t('ssp_inventory_item_asset_id_label')}:{' '}
                        <Link
                          to={`/assets?asset=${encodeURIComponent(assetId)}`}
                          data-testid="ssp-inventory-item-asset-link"
                        >
                          {assetId}
                        </Link>
                        {assetType && (
                          <>
                            {' · '}
                            {t('ssp_inventory_item_asset_type_label')}: {assetType}
                          </>
                        )}
                      </small>
                    </>
                  )}
                  <ResponsibleView metadata={ssp.metadata} value={item.responsibleParties} testId="ssp-inventory-responsible" />
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </section>
  );
}

function ByComponentItem({ by, title, control, requirement, metadata }: { by: ByComponent; title: string; control?: Control; requirement: SspImplementedRequirement; metadata: Metadata }) {
  const { t } = useI18n();
  const statusRemarks = getImplementationStatusRemarks(by);
  return (
    <li data-testid="ssp-by-component">
      <strong>{title}</strong> <StatusLabel status={getImplementationStatus(by)} />{' '}
      <MarkupView value={by.description} label={t('common_description')} />
      {control && (by.setParameters ?? []).length > 0 && (
        // This component's own values (ADR-0051 §8): by-component first, then the requirement.
        <div data-testid="ssp-by-component-statement">
          <Statement
            control={control}
            layers={[
              { source: 'by-component', setParameters: by.setParameters },
              { source: 'requirement', setParameters: requirement.setParameters },
            ]}
          />
        </div>
      )}
      <ResponsibleView metadata={metadata} value={by.responsibleRoles} />
      {lacksReason(by) && (
        <div data-testid="ssp-by-component-no-reason">
          <small>
            <Icon name="warning" /> {t('bc_not_applicable_reason')}
          </small>
        </div>
      )}
      {statusRemarks ? (
        <div data-testid="ssp-by-component-status-remarks">
          <small>
            <Icon name="remarks" />{' '}
            <MarkupView
              value={statusRemarks}
              label={t('bc_status_remarks_label')}
            />
          </small>
        </div>
      ) : null}
    </li>
  );
}

function ControlImplementationView({ record, missing, refreshKey, onChanged }: { record: StoredArtifact<SystemSecurityPlan>; missing: readonly Control[]; refreshKey: number; onChanged: () => void }) {
  const ssp = record.artifact;
  const { t } = useI18n();
  const [selected, select] = useStatusFilter();
  const [attributes, setAttributes] = useAttributeFilter();
  const catalogIndex = useCatalogIndex(refreshKey);
  // Through the SSP's import profile first, so its tailoring shows (ADR-0050 §5); a control that is
  // withdrawn or gone stays, greyed out (ADR-0055 §3).
  const href = ssp.importProfile?.href;
  const stateOf = useMemo(() => requirementStateResolver(catalogIndex, href, ssp.backMatter), [catalogIndex, href, ssp.backMatter]);
  const components = ssp.systemImplementation?.components ?? [];
  const requirements = ssp.controlImplementation?.implementedRequirements ?? [];
  const gaps = <MissingControls ssp={record} missing={missing} onAdded={onChanged} />;
  if (requirements.length === 0) return <>{gaps}<EmptyTab>{t('ssp_requirements_none')}</EmptyTab></>;
  const titleOf = (bc: ByComponent) => components.find((c) => c.uuid === bc.componentUuid)?.title ?? bc.componentUuid;
  const rows = requirements.map((ir) => {
    const resolved = stateOf(ir.controlId);
    return { ir, resolved, status: filterStatusOf(ir, resolved) };
  });
  // Without the catalogs nobody knows what is still required: no counts and no filtered rows that would change at once.
  const ready = catalogIndex !== null;
  const filtered = activeAttributes(attributes).length > 0;
  // By requirement, as nothing keeps an SSP from naming a control twice; one nobody knows has no values (ADR-0097 §10).
  const entriesOf = (some: typeof rows) =>
    some.map(({ ir, resolved }): [string, Control] => [ir.uuid, resolved.control ?? { id: ir.controlId, title: ir.controlId }]);
  const matching = (some: typeof rows) => {
    const result = filterByAttributes(entriesOf(some), attributes);
    const uuids = new Set(result.shown.map(([uuid]) => uuid));
    return { result, rows: some.filter((r) => uuids.has(r.ir.uuid)) };
  };
  // Each filter counts what the other one leaves.
  const { result, rows: shown } = matching(selected ? rows.filter((r) => r.status === selected) : rows);
  const visible = ready || !(selected || filtered) ? shown : [];
  const outside = ready ? controlsOutside(requirements.map((r) => r.controlId), catalogIndex, attributes) : undefined;
  return (
    <section data-testid="ssp-section-control-impl">
      {gaps}
      <div className="status-filter-place">
        {ready && <AttributeFilterBar entries={entriesOf(rows)} filter={attributes} onChange={setAttributes} result={result} />}
        {ready && <StatusFilter statuses={matching(rows).rows.map((r) => r.status)} selected={selected} onSelect={select} />}
      </div>
      {outside && outside.count > 0 && (
        <p data-testid="ssp-controls-outside">
          <Icon name="tip" /> {t('ssp_controls_outside', { count: outside.count })}{' '}
          {outside.catalogs.map(({ uuid, title }, i) => (
            <span key={uuid}>
              {i > 0 && ', '}
              <Link to={catalogControlsPath(uuid, attributes.chosen)}>{title}</Link>
            </span>
          ))}
        </p>
      )}
      {ready && visible.length === 0 && <EmptyTab>{t(filtered ? 'ssp_filter_none_attributes' : 'ssp_filter_none')}</EmptyTab>}
      <table className="control-requirements-table" data-testid="ssp-requirements-table">
        <colgroup>
          <col className="control-requirements-col-control" />
          <col className="control-requirements-col-detail" />
        </colgroup>
        <thead>
          <tr>
            <th>{t('cdef_requirements_col_control')}</th>
            <th>{t('ssp_requirements_col_implementation')}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map(({ ir, resolved: { state, control, catalogLibraryPath } }) => {
            return (
              <tr
                key={ir.uuid}
                data-testid="ssp-requirement"
                data-requirement-state={state}
                className={isNotRequired(state) ? 'is-not-required' : undefined}
              >
                <td>
                  {control ? (
                    <ControlDisplay
                      control={control}
                      setParameters={ir.setParameters}
                      viewerUrl={state === 'removed' ? undefined : viewerHref(catalogLibraryPath)}
                      removed={state === 'removed'}
                      full
                    />
                  ) : (
                    <>
                      <code data-testid="ssp-requirement-unresolved">
                        <ControlRef reference={ir.controlId} lookedUp={!!catalogIndex} />
                      </code>{' '}
                      {state === 'removed' && <RequirementStateBadge state={state} />}
                    </>
                  )}
                </td>
                <td>
                  {(ir.byComponents ?? []).length === 0 && !(ir.statements ?? []).some((st) => st.byComponents?.length) && !isNotRequired(state) && <StatusLabel />}
                  <ResponsibleView metadata={ssp.metadata} value={ir.responsibleRoles} testId="ssp-requirement-responsible" />
                  {control && suggestsImplemented(ir, control) && (
                    <p role="note" data-testid="ssp-suggest-implemented">
                      <small>
                        <Icon name="tip" /> {t('resp_suggest_implemented')}
                      </small>
                    </p>
                  )}
                  <ul className="by-components" data-testid="ssp-by-components">
                    {(ir.byComponents ?? []).map((bc) => (
                      <ByComponentItem key={bc.uuid} by={bc} title={titleOf(bc)} control={control} requirement={ir} metadata={ssp.metadata} />
                    ))}
                  </ul>
                  {(ir.statements ?? []).map((statement) => (
                    <div key={statement.uuid} data-testid="ssp-statement">
                      <small>{t('ssp_statement', { statement: getStatementName(statement.statementId, control?.parts) })}</small>
                      {statement.remarks ? <MarkupView value={statement.remarks} label={t('md_remarks_label')} /> : null}
                      <ul className="by-components">
                        {(statement.byComponents ?? []).map((bc) => (
                          <ByComponentItem key={bc.uuid} by={bc} title={titleOf(bc)} control={control} requirement={ir} metadata={ssp.metadata} />
                        ))}
                      </ul>
                    </div>
                  ))}
                  {ir.remarks ? (
                    <div data-testid="ssp-requirement-remarks">
                      <small>
                        <Icon name="remarks" /> <MarkupView value={ir.remarks} label={t('md_remarks_label')} />
                      </small>
                    </div>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function SspDetailPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { record, reload } = useArtifactRecord<SystemSecurityPlan>('systemSecurityPlan', uuid);
  const [refreshKey, setRefreshKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const state = useSspState(uuid, refreshKey);
  const changed = () => {
    reload();
    setRefreshKey((k) => k + 1);
  };

  if (record === undefined) return <main>{t('common_loading')}</main>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/ssps"
        listLabel={t('landing_feature_ssps')}
        message={t('ssp_not_found')}
        testId="ssp-not-found"
      />
    );
  }
  const ssp = record.artifact;
  return (
    <ArtifactPage
      type="systemSecurityPlan"
      record={record}
      testId="ssp-detail"
      onUpdated={reload}
      listPath="/ssps"
      listLabel={t('landing_feature_ssps')}
      editPath={`/ssps/${record.uuid}/edit`}
      editTestId="ssp-edit"
      actions={<HeaderAction icon="poam" label={t('actions_heading')} to={`/ssps/${record.uuid}/actions`} testId="ssp-update-actions" />}
      menu={[
        { icon: 'download', label: t('excel_save'), onClick: () => setSaving(true), testId: 'ssp-excel-save' },
        { icon: 'upload', label: t('excel_load'), to: '/ssps/excel', testId: 'ssp-excel-load' },
      ]}
      summary={
        <>
          <SspStatePanel state={state} />
          {saving && <SaveExcelOfPage record={record} onClose={() => setSaving(false)} />}
        </>
      }
      banner={<MissingLibraryCatalogs ssp={ssp} refreshKey={refreshKey} onImported={changed} />}
      tabs={[
        {
          id: 'import-profile',
          label: t('tab_import_profile'),
          render: () => (
            <ImportProfileView
              record={record}
              onBind={async (bind) => {
                await saveResolvedReference(record, (draft) => {
                  draft.importProfile = { ...draft.importProfile, href: bind(draft) };
                });
                changed();
              }}
            />
          ),
        },
        {
          id: 'characteristics',
          label: t('tab_characteristics'),
          render: () => <CharacteristicsView ssp={ssp} sspUuid={record.uuid} onChanged={changed} />,
        },
        {
          id: 'implementation',
          label: t('tab_implementation'),
          count: ssp.systemImplementation?.components?.length ?? 0,
          render: () => <ImplementationView record={record} onChanged={changed} />,
        },
        {
          id: 'control-implementation',
          label: t('tab_control_implementation'),
          count: ssp.controlImplementation?.implementedRequirements?.length ?? 0,
          render: () => <ControlImplementationView record={record} missing={state?.missing ?? []} refreshKey={refreshKey} onChanged={changed} />,
        },
      ]}
    />
  );
}
