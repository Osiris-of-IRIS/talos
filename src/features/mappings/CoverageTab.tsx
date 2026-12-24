// How far the chosen SSPs cover the source of a mapping: totals, filter, and the controls and SSPs behind each result.
// Decision IDs: ADR-0073 §3–§4, ADR-0037 (groups with their subgroups).
import { memo, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { failedControls } from '@/data/assessedSsp';
import type { CatalogIndex } from '@/data/catalogResolution';
import type { StoredArtifact } from '@/data/db';
import { descendantChain } from '@/data/sspGroupHierarchy';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import { useAssessmentPlansStore } from '@/features/assessmentPlans/store';
import { useAssessmentResultsStore } from '@/features/assessmentResults/store';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { ControlRef } from '@/features/shared/ControlRef';
import { useWorkspaceSspGroups } from '@/features/shared/useWorkspaceSspGroups';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import type { MappingCollection } from '@/models/mappingCollection';
import type { SspGroup } from '@/models/sspGroup';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { MarkupView } from '@/shared/MarkupView';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { levelKey, targetStatusKey } from './coverageLabels';
import {
  computeCoverage,
  controlStatuses,
  COVERAGE_LEVELS,
  type CoverageControl,
  type CoverageTarget,
} from './mappingCoverage';
import { relationshipName } from './relationshipName';

/** `scope`: '' for all, else `ssp:<uuid>` or `group:<uuid>`. */
function inScope(scope: string, ssps: StoredArtifact<SystemSecurityPlan>[], groups: SspGroup[]) {
  const uuid = scope.slice(scope.indexOf(':') + 1);
  if (scope.startsWith('ssp:')) return ssps.filter((s) => s.uuid === uuid);
  if (!scope) return ssps;
  const chain = new Set(descendantChain(uuid, groups));
  return ssps.filter((s) => getSspGroupIds(s.artifact).some((g) => chain.has(g)));
}

function Target({ target }: { target: CoverageTarget }) {
  const { t } = useI18n();
  const control = target.foundBy === 'label' ? undefined : target.control;
  return (
    <li>
      {control ? (
        <>
          <ControlRef reference={target.idRef} control={control} /> <MarkupView value={control.title} />
        </>
      ) : (
        <span title={target.idRef}>{target.foundBy === 'label' ? target.idRef : target.name}</span>
      )}
      {' — '}
      {target.status === 'gone' && (
              <>
                <Icon name="warning" />{' '}
              </>
            )}
      <strong>{t(targetStatusKey(target.status))}</strong>
      {target.ssps.length > 0 && (
        <details>
          <summary>{t('coverage_ssps', { count: String(target.ssps.length) })}</summary>
          {target.ssps.map((s, i) => (
            <div key={i}>
              <Link to={`/ssps/${s.uuid}`}>{s.title}</Link>: {t(targetStatusKey(s.bucket))}
            </div>
          ))}
        </details>
      )}
    </li>
  );
}

const Row = memo(function Row({ control }: { control: CoverageControl }) {
  const { t } = useI18n();
  return (
    <tr data-testid="coverage-row">
      <td>
        {control.source.control ? (
          <>
            <ControlRef reference={control.source.idRef} control={control.source.control} />{' '}
            <MarkupView value={control.source.control.title} />
          </>
        ) : (
          control.source.name
        )}
      </td>
      <td style={{ whiteSpace: 'normal' }}>{t(levelKey(control.level))}</td>
      <td>
        {control.entries.map((e, i) => (
          <div key={i}>
            {relationshipName(t, e.relationship)}
            <ul>
              {e.targets.map((target, j) => (
                <Target key={j} target={target} />
              ))}
            </ul>
          </div>
        ))}
      </td>
    </tr>
  );
});

export function CoverageTab({ collection, index }: { collection: MappingCollection; index: CatalogIndex }) {
  const { t } = useI18n();
  const ssps = useWorkspaceSsps();
  const groups = useWorkspaceSspGroups();
  const { items: plans, load: loadPlans } = useAssessmentPlansStore();
  const { items: results, load: loadResults } = useAssessmentResultsStore();
  useEffect(() => {
    void loadPlans();
    void loadResults();
  }, [loadPlans, loadResults]);
  const [scope, setScope] = useState('');
  const [filter, setFilter] = useState('');
  const coverage = useMemo(
    () => computeCoverage(collection, index, controlStatuses(inScope(scope, ssps, groups), index, failedControls(results, plans, ssps))),
    [collection, index, scope, ssps, groups, results, plans],
  );
  if (ssps.length === 0) {
    return (
      <div data-testid="coverage-no-ssps">
        <EmptyTab>{t('ssp_empty')}</EmptyTab>
      </div>
    );
  }
  const { controls, counts, mapped } = coverage;
  const shown = controls.filter((c) => (filter ? c.level === filter : c.level !== 'no-counterpart'));
  return (
    <>
      <p>{t('coverage_intro')}</p>
      <div className="fields fields--bar">
        <Field label={t('coverage_scope')}>
          <select data-testid="coverage-scope" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="">{t('coverage_scope_all')}</option>
            {groups.length > 0 && (
              <optgroup label={t('coverage_scope_groups')}>
                {groups.map((g) => (
                  <option key={g.uuid} value={`group:${g.uuid}`}>
                    {g.title}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label={t('dashboard_table_col_ssp')}>
              {ssps.map((s) => (
                <option key={s.uuid} value={`ssp:${s.uuid}`}>
                  {s.artifact.metadata.title}
                </option>
              ))}
            </optgroup>
          </select>
        </Field>
        <Field label={t('coverage_filter')}>
          <select data-testid="coverage-filter" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">{t('coverage_mapped')}</option>
            {COVERAGE_LEVELS.map((l) => (
              <option key={l} value={l}>
                {t(levelKey(l))}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <table className="mapping-table">
        <tbody>
          <tr>
            <th scope="row">{t('coverage_mapped')}</th>
            <td data-testid="coverage-mapped">{mapped}</td>
          </tr>
          {COVERAGE_LEVELS.map((l) => (
            <tr key={l}>
              <th scope="row">{t(levelKey(l))}</th>
              <td data-testid={`coverage-count-${l}`}>
                {counts[l]}
                {l !== 'no-counterpart' && mapped > 0 && ` (${Math.round((counts[l] / mapped) * 100)} %)`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {shown.length === 0 ? (
        <p>{t('mapping_no_match')}</p>
      ) : (
        <table className="mapping-table">
          <thead>
            <tr>
              <th>{t('mapping_col_source')}</th>
              <th>{t('tab_coverage')}</th>
              <th>{t('mapping_col_target')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((c) => (
              <Row key={c.key} control={c} />
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
