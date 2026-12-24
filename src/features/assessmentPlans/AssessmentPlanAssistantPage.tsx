// Assessment Plan Assistant (ticket #11a, ADR-0057): scope an assessment run to SSPs (one, a group
// with its subgroups, an asset type, all) and optionally narrow its controls (catalog or profile with
// or without nested imports, methods, objectives, responsible roles, BSI action words,
// component-definitions); preview per SSP, then one plan per SSP, all tagged with the run's keyword.
// SSPs are a gated workflow input (ADR-0040 §6, G9): only compliant ones are planned.
// Decision IDs: ADR-0057, ADR-0040, ADR-0037, ADR-0045.
import { errorMessage } from '@/shared/messages';
import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { OscalNote } from '@/shared/OscalNote';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { useToast } from '@/shared/toast';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';
import { useWorkspaceSspGroups } from '@/features/shared/useWorkspaceSspGroups';
import { useWorkspaceArtifacts } from '@/features/shared/useWorkspaceArtifacts';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { gateDecision } from '@/models/compliance';
import { ArtifactRepository } from '@/data/artifactRepository';
import { loadUserSettings } from '@/data/userSettingsStore';
import { parseCommaList } from '@/data/commaList';
import { descendantChain } from '@/data/sspGroupHierarchy';
import { getSspGroupIds } from '@/data/sspGroupMembership';
import { getSspAssetType } from '@/features/ssps/sspAssetType';
import {
  controlSourceKeys,
  generateAssessmentPlan,
  type AssessmentScopeFilters,
  type GenerateAssessmentPlanResult,
} from '@/data/assessmentPlanGeneration';
import { ASSESSMENT_METHODS, controlActionWord } from '@/models/assessmentObjectives';
import { logger } from '@/shared/logger';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { StoredArtifact } from '@/data/db';
import type { SystemSecurityPlan } from '@/models/ssp';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

type ScopeMode = 'ssp' | 'group' | 'asset-type' | 'all';

const toggle = (list: string[], value: string, on: boolean) =>
  on ? [...list, value] : list.filter((x) => x !== value);

export function AssessmentPlanAssistantPage() {
  const { t } = useI18n();
  const titleRequired = useId();
  const { showToast } = useToast();
  const ssps = useWorkspaceSsps();
  const groups = useWorkspaceSspGroups();
  const catalogs = useWorkspaceArtifacts<Catalog>('catalog');
  const profiles = useWorkspaceArtifacts<Profile>('profile');
  const componentDefinitions = useWorkspaceArtifacts<ComponentDefinition>('componentDefinition');
  const index = useCatalogIndex();
  const gate = useInputGate(ssps, 'assessment-plan-ssp');

  const [title, setTitle] = useState('');
  const [keyword, setKeyword] = useState('');
  const [mode, setMode] = useState<ScopeMode>('ssp');
  const [sspUuid, setSspUuid] = useState('');
  const [groupUuid, setGroupUuid] = useState('');
  const [assetType, setAssetType] = useState('');
  const [sourceUuid, setSourceUuid] = useState('');
  const [includeNested, setIncludeNested] = useState(true);
  const [methods, setMethods] = useState<string[]>([]);
  const [objectiveIds, setObjectiveIds] = useState('');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [actionWords, setActionWords] = useState<string[]>([]);
  const [cdefUuids, setCdefUuids] = useState<string[]>([]);
  const [generating, setGenerating] = useState(false);
  const [created, setCreated] = useState<StoredArtifact<AssessmentPlan>[] | null>(null);
  const saved = useUnsavedChanges({ title, keyword, mode, sspUuid, groupUuid, assetType, sourceUuid, includeNested, methods, objectiveIds, roleIds, actionWords, cdefUuids });

  const assetTypes = useMemo(
    () =>
      [
        ...new Set(ssps.map((s) => getSspAssetType(s.artifact)).filter((x): x is string => !!x)),
      ].sort(),
    [ssps],
  );
  const scoped = useMemo<StoredArtifact<SystemSecurityPlan>[]>(() => {
    if (mode === 'all') return ssps;
    if (mode === 'ssp') return ssps.filter((s) => s.uuid === sspUuid);
    if (mode === 'asset-type')
      return ssps.filter((s) => assetType && getSspAssetType(s.artifact) === assetType);
    if (!groupUuid) return [];
    const inScope = new Set(descendantChain(groupUuid, groups));
    return ssps.filter((s) => getSspGroupIds(s.artifact).some((g) => inScope.has(g)));
  }, [mode, ssps, sspUuid, assetType, groupUuid, groups]);

  const roles = useMemo(() => {
    const byId = new Map<string, string>();
    for (const s of scoped)
      for (const r of s.artifact.metadata.roles ?? [])
        if (!byId.has(r.id)) byId.set(r.id, r.title || r.id);
    return [...byId].sort((a, b) => a[1].localeCompare(b[1]));
  }, [scoped]);
  const knownActionWords = useMemo(() => {
    const words = new Set<string>();
    for (const resolved of index?.byControlId.values() ?? []) {
      const w = controlActionWord(resolved.control);
      if (w) words.add(w);
    }
    return [...words].sort((a, b) => a.localeCompare(b, 'de'));
  }, [index]);

  const filters: AssessmentScopeFilters = {
    ...(sourceUuid ? { controlSource: { uuid: sourceUuid, includeNested } } : {}),
    ...(methods.length ? { methods } : {}),
    ...(parseCommaList(objectiveIds).length ? { objectiveIds: parseCommaList(objectiveIds) } : {}),
    ...(roleIds.length ? { roleIds } : {}),
    ...(actionWords.length ? { actionWords } : {}),
    ...(cdefUuids.length ? { componentDefinitionUuids: cdefUuids } : {}),
  };
  const filtersKey = JSON.stringify(filters);
  // Resolved once per run, not once per SSP (a profile's imports can be large).
  const sourceKeys = useMemo(
    () =>
      sourceUuid
        ? controlSourceKeys({ uuid: sourceUuid, includeNested }, catalogs, profiles)
        : undefined,
    [sourceUuid, includeNested, catalogs, profiles],
  );
  const runKeyword = keyword.trim() || title.trim();

  // Preview: pure generation per SSP (cheap: one baseline resolution per SSP, linear in its requirements).
  const preview = useMemo(() => {
    if (!index) return [];
    return scoped.map((ssp) => {
      const decision = gateDecision(gate.reports.get(ssp.uuid));
      const result: GenerateAssessmentPlanResult = generateAssessmentPlan({
        ssp,
        index,
        catalogs,
        profiles,
        componentDefinitions,
        filters: JSON.parse(filtersKey) as AssessmentScopeFilters,
        keyword: runKeyword,
        title: title.trim(),
        controlSourceKeys: sourceKeys,
      });
      return { ssp, decision, result };
    });
  }, [index, scoped, gate.reports, catalogs, profiles, componentDefinitions, filtersKey, runKeyword, title, sourceKeys]);

  const plannable = preview.filter((p) => p.decision.usable && !p.result.empty);
  const pending = preview.some((p) => !p.decision.usable && p.decision.reason === 'pending');
  const canGenerate = !!title.trim() && plannable.length > 0 && !pending && !generating;

  async function onGenerate() {
    setGenerating(true);
    const started = performance.now();
    try {
      const { creator, documents } = await loadUserSettings();
      const repo = ArtifactRepository.forType<AssessmentPlan>('assessmentPlan');
      const stored: StoredArtifact<AssessmentPlan>[] = [];
      for (const { ssp } of plannable) {
        if (!(await gate.admit(ssp))) continue; // re-checked at commit time (fail closed)
        const { plan, empty } = generateAssessmentPlan({
          ssp,
          index: index!,
          catalogs,
          profiles,
          componentDefinitions,
          filters,
          keyword: runKeyword,
          title: title.trim(),
          creator,
          versioning: documents.versioning,
          controlSourceKeys: sourceKeys,
        });
        if (empty) continue;
        stored.push(
          await repo.create({
            uuid: plan.uuid,
            type: 'assessmentPlan',
            origin: 'user',
            artifact: plan,
          }),
        );
      }
      logger.info('Assessment plans generated', ['ADR-0057'], {
        plans: stored.length,
        scoped: scoped.length,
        filters: Object.keys(filters),
        durationMs: Math.round(performance.now() - started),
      });
      saved();
      setCreated(stored);
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    } finally {
      setGenerating(false);
    }
  }

  return (
    <main data-testid="ap-assistant">
      <p>
        <Link to="/assessment-plans">← {t('landing_feature_assessment_plans')}</Link>
      </p>
      <h1><Icon name="planAssistant" /> {t('ap_assistant_heading')}</h1>
      <p>{t('ap_assistant_intro')}</p>
      <OscalNote about="assistant_assessment_plan" />
      <fieldset>
        <legend>{t('ap_step_run')}</legend>
        <div className="fields">
        <Field label={t('ap_run_title_label')}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('ap_run_title_placeholder')}
            data-testid="ap-run-title"
          />
        </Field>
        <Field label={t('ap_run_keyword_label')} hint={t('ap_run_keyword_hint')}>
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder={title || t('ap_run_keyword_placeholder')}
            data-testid="ap-run-keyword"
          />
        </Field>
        </div>
      </fieldset>
      <fieldset>
        <legend>{t('ap_step_scope')}</legend>
        <div className="choices">
        {(['ssp', 'group', 'asset-type', 'all'] as const).map((m) => (
          <label key={m}>
            <input
              type="radio"
              name="ap-scope"
              checked={mode === m}
              onChange={() => setMode(m)}
              data-testid={`ap-scope-${m}`}
            />{' '}
            {t(`ap_scope_${m.replace('-', '_')}`)}{' '}
          </label>
        ))}
        </div>
        <div>
          {mode === 'ssp' && (
            <select
              value={sspUuid}
              onChange={(e) => setSspUuid(e.target.value)}
              data-testid="ap-scope-ssp-select"
              aria-label={t('ap_scope_ssp')}
            >
              <option value="">{t('ap_scope_ssp_placeholder')}</option>
              {ssps.map((s) => (
                <option key={s.uuid} value={s.uuid}>
                  {s.artifact.metadata.title}
                  {gate.markerFor(s.uuid) && ` — ${gate.markerFor(s.uuid)}`}
                </option>
              ))}
            </select>
          )}
          {mode === 'group' && (
            <select
              value={groupUuid}
              onChange={(e) => setGroupUuid(e.target.value)}
              data-testid="ap-scope-group-select"
              aria-label={t('ap_scope_group')}
            >
              <option value="">{t('ap_scope_group_placeholder')}</option>
              {groups.map((g) => (
                <option key={g.uuid} value={g.uuid}>
                  {g.title}
                </option>
              ))}
            </select>
          )}
          {mode === 'asset-type' && (
            <select
              value={assetType}
              onChange={(e) => setAssetType(e.target.value)}
              data-testid="ap-scope-asset-type-select"
              aria-label={t('ap_scope_asset_type')}
            >
              <option value="">{t('ap_scope_asset_type_placeholder')}</option>
              {assetTypes.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}
        </div>
      </fieldset>
      <details data-testid="ap-filters">
        <summary>{t('ap_step_filters')}</summary>
        <p>
          <small>{t('ap_filters_hint')}</small>
        </p>
        <div className="fields fields--bar">
          <Field label={t('ap_filter_source')}>
            <select
              value={sourceUuid}
              onChange={(e) => setSourceUuid(e.target.value)}
              data-testid="ap-filter-source"
            >
              <option value="">{t('ap_filter_source_any')}</option>
              <optgroup label={t('bootstrap_single_source_group_catalogs')}>
                {catalogs.map((c) => (
                  <option key={c.uuid} value={c.uuid}>
                    {c.artifact.metadata.title}
                  </option>
                ))}
              </optgroup>
              <optgroup label={t('bootstrap_single_source_group_profiles')}>
                {profiles.map((p) => (
                  <option key={p.uuid} value={p.uuid}>
                    {p.artifact.metadata.title}
                  </option>
                ))}
              </optgroup>
            </select>
          </Field>
          {profiles.some((p) => p.uuid === sourceUuid) && (
            <label>
              <input
                type="checkbox"
                checked={includeNested}
                onChange={(e) => setIncludeNested(e.target.checked)}
                data-testid="ap-filter-nested"
              />{' '}
              {t('ap_filter_nested')}
            </label>
          )}
        </div>
        <div className="choices">
          <strong>{t('ap_filter_methods')}</strong>
          {ASSESSMENT_METHODS.map((m) => (
            <label key={m}>
              <input
                type="checkbox"
                checked={methods.includes(m)}
                onChange={(e) => setMethods((l) => toggle(l, m, e.target.checked))}
                data-testid={`ap-filter-method-${m.toLowerCase()}`}
              />{' '}
              {t(`ap_method_${m.toLowerCase()}`)}{' '}
            </label>
          ))}
        </div>
        <div className="fields">
          <Field label={t('ap_filter_objectives')}>
            <input
              value={objectiveIds}
              onChange={(e) => setObjectiveIds(e.target.value)}
              placeholder={t('ap_filter_objectives_placeholder')}
              data-testid="ap-filter-objectives"
            />
          </Field>
        </div>
        {roles.length > 0 && (
          <div className="choices">
            <strong>{t('ap_filter_roles')}</strong>
            {roles.map(([id, label]) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={roleIds.includes(id)}
                  onChange={(e) => setRoleIds((l) => toggle(l, id, e.target.checked))}
                  data-testid="ap-filter-role"
                />{' '}
                {label}{' '}
              </label>
            ))}
          </div>
        )}
        {knownActionWords.length > 0 && (
          <div className="choices">
            <strong>{t('ap_filter_action_words')}</strong>
            {knownActionWords.map((w) => (
              <label key={w}>
                <input
                  type="checkbox"
                  checked={actionWords.includes(w)}
                  onChange={(e) => setActionWords((l) => toggle(l, w, e.target.checked))}
                  data-testid="ap-filter-action-word"
                  value={w}
                />{' '}
                {w}{' '}
              </label>
            ))}
          </div>
        )}
        {componentDefinitions.length > 0 && (
          <p>
            {t('ap_filter_component_definitions')}{' '}
            {componentDefinitions.map((c) => (
              <label key={c.uuid}>
                <input
                  type="checkbox"
                  checked={cdefUuids.includes(c.uuid)}
                  onChange={(e) => setCdefUuids((l) => toggle(l, c.uuid, e.target.checked))}
                  data-testid="ap-filter-cdef"
                />{' '}
                {c.artifact.metadata.title}{' '}
              </label>
            ))}
          </p>
        )}
      </details>
      <section data-testid="ap-preview">
        <h2>{t('ap_preview_heading')}</h2>
        {!index && <p>{t('common_loading')}</p>}
        {index && preview.length === 0 && <p>{t('ap_preview_none')}</p>}
        <ul>
          {preview.map(({ ssp, decision, result }) => (
            <li
              key={ssp.uuid}
              data-testid="ap-preview-item"
              data-usable={String(decision.usable && !result.empty)}
            >
              <Link to={`/ssps/${ssp.uuid}`}>{ssp.artifact.metadata.title}</Link>:{' '}
              {!decision.usable ? (
                decision.reason === 'pending' ? (
                  t('ap_preview_checking')
                ) : (
                  <>
                    <Icon name="warning" /> {t('ap_preview_blocked')}{' '}
                    <ComplianceBadge report={decision.report} title={ssp.artifact.metadata.title} />
                  </>
                )
              ) : result.empty ? (
                t('ap_preview_empty')
              ) : (
                t('ap_preview_count', {
                  count: String(result.rows.length),
                  skipped: String(result.skipped.length),
                })
              )}
            </li>
          ))}
        </ul>
      </section>
      <button
        type="button"
        disabled={!canGenerate}
        onClick={() => void onGenerate()}
        data-testid="ap-generate"
        aria-describedby={title.trim() ? undefined : titleRequired}
      >
        {generating ? t('ap_generating') : t('ap_generate', { count: String(plannable.length) })}
      </button>{' '}
      {!title.trim() && <small id={titleRequired}>{t('ap_run_title_required')}</small>}
      {gate.notice}
      {created && (
        <section data-testid="ap-result" role="status">
          <p>{t('ap_result_summary', { count: String(created.length), keyword: runKeyword })}</p>
          <ul>
            {created.map((r) => (
              <li key={r.uuid}>
                <Link to={`/assessment-plans/${r.uuid}`}>{r.artifact.metadata.title}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
