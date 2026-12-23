// Component-definition read page (ADR-0047): Metadata · Imports · Components · Capabilities · Back-Matter.
// Removed and withdrawn controls are greyed out (ADR-0055 §3).
// Decision IDs: ADR-0003, ADR-0009, ADR-0008, ADR-0047, ADR-0055 (IMPL-001).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MarkupView } from '@/shared/MarkupView';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ControlRef } from '@/features/shared/ControlRef';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { ParamRef } from '@/features/shared/ParamRef';
import { RequirementStateBadge } from '@/features/shared/RequirementStateBadge';
import { isNotRequired, requirementStateResolver } from '@/data/requirementState';
import { viewerHref } from '@/config';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { useWorkspaceComponentDefinitions } from '@/features/shared/useWorkspaceComponentDefinitions';
import { buildImportTree, unresolvedImportHrefs } from '@/data/componentImportResolution';
import { ImportTreeView } from './ImportTreeView';
import { CapabilitiesView } from './CapabilitiesView';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import type { ComponentDefinition, DefinedComponent } from '@/models/componentDefinition';
import { Icon } from '@/shared/icon/Icon';

function requirementCount(c: DefinedComponent): number {
  return (c.controlImplementations ?? []).reduce(
    (sum, ci) => sum + ci.implementedRequirements.length,
    0,
  );
}

function ComponentsView({ cd }: { cd: ComponentDefinition }) {
  const { t } = useI18n();
  const catalogIndex = useCatalogIndex();
  // Every component starts collapsed (item 3): a scannable list first, full detail on click.
  const expanded = useExpandedSet();
  if (!cd.components?.length) return <EmptyTab>{t('cdef_components_none')}</EmptyTab>;
  return (
    <>
      {cd.components?.map((c) => {
        const isOpen = expanded.isExpanded(c.uuid);
        return (
          <section key={c.uuid} className="collapsible-section" data-testid="compdef-component">
            <button
              type="button"
              className="collapsible-toggle"
              data-testid="compdef-component-summary"
              aria-expanded={isOpen}
              aria-label={t(
                isOpen ? 'cdef_component_collapse_aria' : 'cdef_component_expand_aria',
                {
                  title: c.title,
                },
              )}
              onClick={() => expanded.toggle(c.uuid)}
            >
              {isOpen ? '▾' : '▸'} {c.title} <small>[{c.type}]</small>{' '}
              <small>
                · {t('cdef_component_requirements_count', { count: requirementCount(c) })}
              </small>
            </button>
            {isOpen && (
              <div className="collapsible-body" data-testid="compdef-component-body">
                <h3>
                  <MarkupView value={c.title} label={t('cdef_field_component_title')} />{' '}
                  <small>[{c.type}]</small>
                </h3>
                <MarkupView
                  value={c.description}
                  multiline
                  label={t('cdef_field_component_description')}
                />
                {c.controlImplementations?.map((ci) => {
                  // Through the control-implementation's source first (ADR-0050 §5).
                  const stateOf = requirementStateResolver(catalogIndex, ci.source, cd.backMatter);
                  return (
                  <div key={ci.uuid}>
                    <h4>{t('cdef_control_implementation_heading')}</h4>
                    <MarkupView
                      value={ci.description}
                      multiline
                      label={t('cdef_field_ci_description')}
                    />
                    <table
                      className="control-requirements-table"
                      data-testid="compdef-requirements-table"
                    >
                      <colgroup>
                        <col className="control-requirements-col-control" />
                        <col className="control-requirements-col-detail" />
                      </colgroup>
                      <thead>
                        <tr>
                          <th>{t('cdef_requirements_col_control')}</th>
                          <th>{t('cdef_requirements_col_description')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ci.implementedRequirements.map((ir) => {
                          const { state, control, catalogLibraryPath } = stateOf(ir.controlId);
                          return (
                            <tr
                              key={ir.uuid}
                              data-testid="compdef-requirement"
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
                                    <code data-testid="compdef-requirement-unresolved">
                                      <ControlRef
                                        reference={ir.controlId}
                                        lookedUp={!!catalogIndex}
                                      />
                                    </code>{' '}
                                    {state === 'removed' && <RequirementStateBadge state={state} />}
                                  </>
                                )}
                              </td>
                              <td>
                                {ir.description ? (
                                  <MarkupView
                                    value={ir.description}
                                    label={t('cdef_field_ir_description')}
                                  />
                                ) : null}
                                {ir.setParameters && ir.setParameters.length > 0 && (
                                  <ul data-testid="compdef-set-parameters">
                                    {ir.setParameters.map((sp) => (
                                      <li key={sp.paramId}>
                                        λ{' '}
                                        <ParamRef
                                          id={sp.paramId}
                                          param={control?.params?.find((p) => p.id === sp.paramId)}
                                        />{' '}
                                        ={' '}
                                        {(sp.values ?? []).join(', ') || '—'}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                                {ir.remarks ? (
                                  <div data-testid="compdef-requirement-remarks">
                                    <small>
                                      <Icon name="remarks" />{' '}
                                      <MarkupView
                                        value={ir.remarks}
                                        label={t('md_remarks_label')}
                                      />
                                    </small>
                                  </div>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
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

export function ComponentDefinitionDetailPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { record, reload } = useArtifactRecord<ComponentDefinition>('componentDefinition', uuid);
  // Raised when an open reference was settled: the lists behind the tabs load again (ADR-0064).
  const [refreshKey, setRefreshKey] = useState(0);
  const workspaceComponentDefs = useWorkspaceComponentDefinitions(refreshKey);

  if (record === undefined) return <main>{t('common_loading')}</main>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/component-definitions"
        listLabel={t('landing_feature_component_definitions')}
        message={t('cdef_not_found')}
        testId="compdef-not-found"
      />
    );
  }

  const cd = record.artifact;
  const importTree = buildImportTree(record, workspaceComponentDefs);
  const unresolvedCount = unresolvedImportHrefs(
    cd.importComponentDefinitions,
    cd.backMatter,
    workspaceComponentDefs,
  ).length;
  return (
    <ArtifactPage
      type="componentDefinition"
      record={record}
      testId="compdef-detail"
      listPath="/component-definitions"
      listLabel={t('landing_feature_component_definitions')}
      editPath={`/component-definitions/${record.uuid}/edit`}
      editTestId="compdef-edit"
      onUpdated={() => {
        reload();
        setRefreshKey((k) => k + 1);
      }}
      banner={
        unresolvedCount > 0 && (
          <p role="status" data-testid="cdef-detail-unresolved-banner" className="artifact-warning">
            <Icon name="warning" /> {t('cdef_imports_unresolved_detail_banner', { count: unresolvedCount })}
            {record.origin !== 'library' && (
              <>
                {' '}
                <Link to={`/component-definitions/${record.uuid}/edit?tab=imports`}>
                  <Icon name="edit" /> {t('common_edit')}
                </Link>
              </>
            )}
          </p>
        )
      }
      tabs={[
        {
          id: 'imports',
          label: t('tab_imports'),
          count: cd.importComponentDefinitions?.length ?? 0,
          render: () =>
            importTree.length > 0 ? (
              <section data-testid="cdef-imported-definitions">
                <h2>{t('cdef_imported_definitions_heading', { count: importTree.length })}</h2>
                <ImportTreeView nodes={importTree} />
              </section>
            ) : (
              <EmptyTab>{t('cdef_imports_none')}</EmptyTab>
            ),
        },
        {
          id: 'components',
          label: t('tab_components'),
          count: cd.components?.length ?? 0,
          render: () => <ComponentsView key={refreshKey} cd={cd} />,
        },
        {
          id: 'capabilities',
          label: t('tab_capabilities'),
          count: cd.capabilities?.length ?? 0,
          render: () => <CapabilitiesView cd={cd} />,
        },
      ]}
    />
  );
}
