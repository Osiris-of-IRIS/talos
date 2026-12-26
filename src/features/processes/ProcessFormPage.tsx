// One business process: what BSI asks for, and its protection need with what TALOS proposes (ADR-0110 §1–§3). Decision IDs: ADR-0110, ADR-0086, ADR-0096, ADR-0106.
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ratingsByKey, removeProcess, saveProcess } from '@/data/processStore';
import { ArtifactHeader, HeaderAction, SaveAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { PersonField } from '@/features/shared/PersonField';
import type { Asset } from '@/models/asset';
import { GOALS, proposedNeed, type BusinessProcess, type Goal, type Need, type ProcessData } from '@/models/businessProcess';
import { CommaListInput } from '@/shared/CommaListInput';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { AssetChoice } from './AssetChoice';
import { useProcesses } from './useProcesses';
import './processes.css';

const newProcess = (): BusinessProcess => ({ uuid: globalThis.crypto.randomUUID(), id: '', name: '', responsible: '', purpose: '', assets: [], informationTypes: [], needs: {} });

function GoalFields({ goal, value, proposed, onChange }: { goal: Goal; value: BusinessProcess['needs'][Goal]; proposed: { need: Need; from: string[] } | undefined; onChange: (next: BusinessProcess['needs'][Goal]) => void }) {
  const { t } = useI18n();
  const because = proposed && t('process_need_from', { types: proposed.from.join(', ') });
  const other = proposed && proposed.need !== value?.need;
  return (
    <fieldset data-testid={`process-need-${goal}`}>
      <legend>{t(`attribute_${goal}`)}</legend>
      <div className="fields">
        <Field label={t('assets_table_col_sensitivity')}>
          <select value={value?.need ?? ''} onChange={(e) => onChange(e.target.value ? { need: e.target.value as Need, reason: value?.reason ?? '' } : undefined)} data-testid={`process-need-${goal}-level`}>
            <option value="">{t('process_need_open')}</option>
            <option value="normal">{t('need_normal')}</option>
            <option value="high">{t('need_high')}</option>
          </select>
        </Field>
        <Field label={t('risk_accept_reason')} optional={value?.need !== 'high' && !(value && other)}>
          <textarea rows={2} disabled={!value} value={value?.reason ?? ''} onChange={(e) => value && onChange({ ...value, reason: e.target.value })} data-testid={`process-need-${goal}-reason`} />
        </Field>
      </div>
      {other && (
        <p data-testid={`process-need-${goal}-proposal`}>
          <Icon name="tip" /> {t('process_need_proposal', { need: t(`need_${proposed.need}`), because: because! })}{' '}
          <button type="button" onClick={() => onChange({ need: proposed.need, reason: value?.reason || because! })} aria-label={t('process_need_adopt', { goal: t(`attribute_${goal}`) })}>
            {t('common_adopt')}
          </button>
        </p>
      )}
    </fieldset>
  );
}

function Editor({ start, data, assets }: { start: BusinessProcess; data: ProcessData; assets: readonly Asset[] }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [process, setProcess] = useState(start);
  const saved = useUnsavedChanges(process);
  const stored = data.processes.some((p) => p.uuid === process.uuid);
  const patch = (change: Partial<BusinessProcess>) => setProcess((p) => ({ ...p, ...change }));
  const proposals = useMemo(() => proposedNeed(process, ratingsByKey(data.ratings)), [process, data.ratings]);
  const suggested = useMemo(() => {
    const chosen = new Set(process.assets);
    const own = new Set(process.informationTypes);
    return [...new Set(assets.filter((a) => chosen.has(a.assetId)).flatMap((a) => a.informationTypes.split(',').map((x) => x.trim()).filter(Boolean)))].filter((x) => !own.has(x));
  }, [assets, process.assets, process.informationTypes]);

  const taken = data.processes.some((p) => p.id === process.id.trim() && p.uuid !== process.uuid);
  const missing = [
    !process.id.trim() && t('process_id'),
    !process.name.trim() && t('process_name'),
    ...GOALS.filter((g) => {
      const need = process.needs[g];
      return need && !need.reason.trim() && (need.need === 'high' || proposals[g]?.need === 'high');
    }).map((g) => t('process_reason_for', { goal: t(`attribute_${g}`) })),
  ].filter((m) => m !== false);

  async function run(action: () => Promise<unknown>, message: string) {
    try {
      await action();
      saved();
      showToast(message, 'success');
      void navigate('/processes');
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }
  return (
    <>
      <ArtifactHeader icon="process" title={start.name || t('processes_new')} sticky>
        <SaveAction
          testId="process-save"
          disabled={missing.length > 0 || taken}
          hint={missing.length > 0 && t('form_still_missing', { fields: missing.join(', ') })}
          onSave={() => void run(() => saveProcess({ ...process, id: process.id.trim(), name: process.name.trim() }), t('process_saved', { name: process.name.trim() }))}
        />
        {stored && (
          <HeaderAction
            icon="delete"
            label={t('common_delete')}
            testId="process-delete"
            onClick={() => globalThis.confirm(t('process_delete_confirm', { name: process.name })) && void run(() => removeProcess(process.uuid), t('process_deleted', { name: process.name }))}
          />
        )}
      </ArtifactHeader>
      <div className="fields">
        <Field label={t('process_id')} hint={taken ? t('process_id_taken') : t('process_id_hint')}>
          <input value={process.id} aria-invalid={taken} onChange={(e) => patch({ id: e.target.value })} data-testid="process-id" />
        </Field>
        <Field label={t('process_name')}>
          <input value={process.name} onChange={(e) => patch({ name: e.target.value })} data-testid="process-name" />
        </Field>
        <PersonField label={t('resp_heading')} hint={t('process_responsible_hint')} value={process.responsible} onChange={(responsible) => patch({ responsible })} testId="process-responsible" optional />
        <Field label={t('process_order')} hint={t('process_order_hint')} optional>
          <input
            type="number"
            min={1}
            step={1}
            value={process.order ?? ''}
            data-testid="process-order"
            onChange={(e) => {
              const order = Number(e.target.value);
              patch({ order: Number.isInteger(order) && order > 0 ? order : undefined });
            }}
          />
        </Field>
      </div>
      <Field label={t('process_purpose')} hint={t('process_purpose_hint')} optional>
        <textarea rows={3} value={process.purpose} onChange={(e) => patch({ purpose: e.target.value })} data-testid="process-purpose" />
      </Field>
      <AssetChoice assets={assets} value={process.assets} onChange={(ids) => patch({ assets: ids })} />
      <Field label={t('common_information_types')} hint={t('common_comma_separated')} optional>
        <CommaListInput value={process.informationTypes} onChange={(informationTypes) => patch({ informationTypes })} ariaLabel={t('common_information_types')} testId="process-information" />
      </Field>
      {suggested.length > 0 && (
        <p>
          <button type="button" onClick={() => patch({ informationTypes: [...process.informationTypes, ...suggested] })} data-testid="process-information-add">
            <Icon name="add" /> {t('process_information_from_assets', { types: suggested.join(', ') })}
          </button>
        </p>
      )}
      <h2>{t('assets_table_col_sensitivity')}</h2>
      <p>{t('process_need_intro')}</p>
      {GOALS.map((goal) => (
        <GoalFields key={goal} goal={goal} value={process.needs[goal]} proposed={proposals[goal]} onChange={(next) => setProcess((p) => ({ ...p, needs: { ...p.needs, [goal]: next } }))} />
      ))}
    </>
  );
}

export function ProcessFormPage() {
  const { t } = useI18n();
  const { uuid } = useParams();
  const { data, assets } = useProcesses();
  const [blank] = useState(newProcess);
  const process = uuid ? data?.processes.find((p) => p.uuid === uuid) : blank;
  return (
    <main data-testid="process-form-page" className="document-page">
      <p>
        <Link to="/processes">← {t('processes_heading')}</Link>
      </p>
      {data && process ? (
        <Editor key={process.uuid} start={process} data={data} assets={assets} />
      ) : (
        <>
          <h1>
            <Icon name="process" /> {t('process_heading')}
          </h1>
          <p>{t(data ? 'process_gone' : 'common_loading')}</p>
        </>
      )}
    </main>
  );
}
