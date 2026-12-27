// The method for risks (ADR-0114 §1, §2): texts, names and criteria of the grades, matrix, limit; and the approval of the management.
// TALOS proposes all of it after BSI 200-3 and 300-1. Decision IDs: ADR-0114, ADR-0086, ADR-0096.
import { useState } from 'react';
import type { StoredArtifact } from '@/data/db';
import { BSI_MATRIX, IMPACTS, LIKELIHOODS, RISK_LEVELS, type RiskLevel, type RiskMatrix } from '@/models/riskLevel';
import { METHOD_TEXTS, hasAllNames, matrixProblems, methodDigest, missingTexts, withMethod, type Grade, type RiskMethod } from '@/models/riskMethod';
import type { SystemSecurityPlan } from '@/models/ssp';
import { Field } from '@/shared/form/Field';
import { useI18n, type TranslateParams } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { ManagementApproval } from './ManagementApproval';
import { changeSsp, type RiskWorkspace } from './riskData';
import './risks.css';

const each = <T extends string, V>(ids: readonly T[], valueOf: (id: T) => V) => Object.fromEntries(ids.map((id) => [id, valueOf(id)])) as Record<T, V>;

/** In the language of the page: from the first save on it is the institution's own text. */
const proposal = (t: (key: string, params?: TranslateParams) => string): RiskMethod => ({
  texts: each(METHOD_TEXTS, (id) => t(`risk_method_proposal_${id}`)),
  likelihood: each(LIKELIHOODS, (id) => ({ name: t(`risk_method_likelihood_${id}`), criterion: t(`risk_method_likelihood_${id}_when`) })),
  impact: each(IMPACTS, (id) => ({ name: t(`risk_method_impact_${id}`), criterion: t(`risk_method_impact_${id}_when`) })),
  levels: each(RISK_LEVELS, (id) => t(`risk_level_${id}`)),
  matrix: BSI_MATRIX,
  acceptable: 'medium',
});

function Grades<T extends string>({ kind, ids, value, onChange }: { kind: 'likelihood' | 'impact'; ids: readonly T[]; value: Record<T, Grade>; onChange: (next: Record<T, Grade>) => void }) {
  const { t } = useI18n();
  const heading = t(`risks_analysis_${kind}`);
  return (
    <fieldset data-testid={`method-${kind}`}>
      <legend>{heading}</legend>
      {ids.map((id, i) => (
        <div key={id} className="fields">
          <Field label={t('risk_method_grade', { n: i + 1 })}>
            <input value={value[id].name} onChange={(e) => onChange({ ...value, [id]: { ...value[id], name: e.target.value } })} data-testid={`method-${kind}-${id}`} />
          </Field>
          <Field label={t('risk_method_criterion', { n: i + 1 })} optional>
            <input value={value[id].criterion} onChange={(e) => onChange({ ...value, [id]: { ...value[id], criterion: e.target.value } })} />
          </Field>
        </div>
      ))}
    </fieldset>
  );
}

function Matrix({ method, onChange }: { method: RiskMethod; onChange: (matrix: RiskMatrix) => void }) {
  const { t } = useI18n();
  const { matrix, likelihood, impact, levels } = method;
  const wrong = matrixProblems(matrix);
  return (
    <section>
      <h3 id="risk-matrix-heading">{t('risk_method_matrix')}</h3>
      <p><small id="risk-matrix-hint">{t('risk_method_matrix_hint')}</small></p>
      <div className="risk-matrix-frame">
        <table className="risk-matrix" aria-labelledby="risk-matrix-heading" aria-describedby="risk-matrix-hint" data-testid="method-matrix">
          <thead>
            <tr>
              <th scope="col">{t('risk_method_matrix_corner')}</th>
              {LIKELIHOODS.map((l) => (
                <th key={l} scope="col">{likelihood[l].name}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...IMPACTS].reverse().map((i) => (
              <tr key={i}>
                <th scope="row">{impact[i].name}</th>
                {LIKELIHOODS.map((l, n) => (
                  <td key={l} data-level={matrix[i][n]}>
                    <select
                      value={matrix[i][n]}
                      aria-label={t('risk_method_matrix_cell', { impact: impact[i].name, likelihood: likelihood[l].name })}
                      aria-invalid={wrong.includes(i)}
                      onChange={(e) => onChange({ ...matrix, [i]: matrix[i].map((level, k) => (k === n ? (e.target.value as RiskLevel) : level)) } as unknown as RiskMatrix)}
                      data-testid={`matrix-${i}-${l}`}
                    >
                      {RISK_LEVELS.map((level) => (
                        <option key={level} value={level}>{levels[level]}</option>
                      ))}
                    </select>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {wrong.length > 0 && <p role="alert"><Icon name="warning" /> {t('message_risk-method-matrix')}</p>}
    </section>
  );
}

function Editor({ home, stored, onChanged }: { home: StoredArtifact<SystemSecurityPlan>; stored: RiskMethod | undefined; onChanged: () => void }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [start] = useState(() => stored ?? proposal(t));
  const [method, setMethod] = useState(start);
  const saved = useUnsavedChanges(method, stored);
  const patch = (change: Partial<RiskMethod>) => setMethod((m) => ({ ...m, ...change }));
  const changed = !stored || methodDigest(method) !== methodDigest(stored);
  const open = stored ? missingTexts(stored) : [];
  const blocked = changed ? t('risk_method_save_first') : open.length > 0 ? t('form_still_missing', { fields: open.map((id) => t(`risk_method_text_${id}`)).join(', ') }) : undefined;

  async function save() {
    try {
      await changeSsp(home.uuid, (ssp) => withMethod(ssp, method), 'Method for risks changed');
      saved();
      showToast(t('risk_method_saved'), 'success');
      onChanged();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }
  return (
    <>
      <p>{t('risk_method_place', { name: home.artifact.metadata.title })}</p>
      {!stored && (
        <p role="note" data-testid="method-proposal">
          <Icon name="tip" /> {t('risk_method_is_proposal')}
        </p>
      )}
      {METHOD_TEXTS.map((id) => (
        <Field key={id} label={t(`risk_method_text_${id}`)} hint={t(`risk_method_hint_${id}`)}>
          <textarea rows={4} value={method.texts[id]} onChange={(e) => patch({ texts: { ...method.texts, [id]: e.target.value } })} data-testid={`method-text-${id}`} />
        </Field>
      ))}
      <Grades kind="likelihood" ids={LIKELIHOODS} value={method.likelihood} onChange={(likelihood) => patch({ likelihood })} />
      <Grades kind="impact" ids={IMPACTS} value={method.impact} onChange={(impact) => patch({ impact })} />
      <fieldset>
        <legend>{t('risk_method_levels')}</legend>
        <div className="fields">
          {RISK_LEVELS.map((id, i) => (
            <Field key={id} label={t('risk_method_grade', { n: i + 1 })}>
              <input value={method.levels[id]} onChange={(e) => patch({ levels: { ...method.levels, [id]: e.target.value } })} data-testid={`method-level-${id}`} />
            </Field>
          ))}
        </div>
      </fieldset>
      <Matrix method={method} onChange={(matrix) => patch({ matrix })} />
      <Field label={t('risk_method_acceptable')} hint={t('risk_method_acceptable_hint')}>
        <select value={method.acceptable} onChange={(e) => patch({ acceptable: e.target.value as RiskLevel })} data-testid="method-acceptable">
          {RISK_LEVELS.map((level) => (
            <option key={level} value={level}>{method.levels[level]}</option>
          ))}
        </select>
      </Field>
      <p>
        <button type="button" disabled={!changed || !hasAllNames(method) || matrixProblems(method.matrix).length > 0} onClick={() => void save()} data-testid="method-save">
          <Icon name="save" /> {t('common_save')}
        </button>{' '}
        {!hasAllNames(method) && <small>{t('message_risk-method-names')}</small>}
      </p>
      {stored && <ManagementApproval home={home} content="risk-method" digest={methodDigest(stored)} blocked={blocked} onChanged={onChanged} />}
    </>
  );
}

export function MethodTab({ data: { home, method, ssps }, onChanged }: { data: RiskWorkspace; onChanged: () => void }) {
  const { t } = useI18n();
  const [chosen, setChosen] = useState('');
  const place = home ?? ssps.find((s) => s.uuid === chosen);
  return (
    <>
      <p>{t('risk_method_intro')}</p>
      {!home && (
        <Field label={t('risk_method_choose')} hint={t(ssps.length > 0 ? 'risk_method_choose_hint' : 'risk_method_no_ssp')}>
          <select value={chosen} onChange={(e) => setChosen(e.target.value)} data-testid="method-home">
            <option value="">{t('ci_param_choice_placeholder')}</option>
            {ssps.map((s) => (
              <option key={s.uuid} value={s.uuid}>{s.artifact.metadata.title}</option>
            ))}
          </select>
        </Field>
      )}
      {place && <Editor key={place.uuid} home={place} stored={method} onChanged={onChanged} />}
    </>
  );
}
