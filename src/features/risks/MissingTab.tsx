// Where BSI asks for a risk analysis: processes with a high need, and assets that its categories do not cover (ADR-0114 §4).
// Decision IDs: ADR-0114, ADR-0110.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { RiskSubject } from '@/data/riskRegister';
import { needOf, GOALS, type BusinessProcess, type Goal } from '@/models/businessProcess';
import type { Asset } from '@/models/asset';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { Modal } from '@/shared/Modal';
import { DraftForm } from './DraftForm';
import type { RiskWorkspace } from './riskData';
import '@/features/poams/actions.css';
import '@/shared/skipOffscreen.css';

export interface DraftTarget {
  subject: RiskSubject;
  goals: readonly Goal[];
  assetIds: readonly string[];
  /** As the process or asset names them. */
  owner: string;
}

const ofProcess = (p: BusinessProcess, goals: readonly Goal[]): DraftTarget => ({ subject: { kind: 'process', id: p.uuid, name: `${p.id} ${p.name}` }, goals, assetIds: p.assets, owner: p.responsible });
/** The goals with a high need; all of them when none is said to be high. */
function ofAsset(a: Asset): DraftTarget {
  const high = GOALS.filter((g) => needOf(a[g]) === 'high');
  return { subject: { kind: 'asset', id: a.assetId, name: a.name }, goals: high.length > 0 ? high : GOALS, assetIds: [a.assetId], owner: a.responsible ?? '' };
}

export function MissingTab({ data, onChanged }: { data: RiskWorkspace; onChanged: () => void }) {
  const { t } = useI18n();
  const [target, setTarget] = useState<DraftTarget | null>(null);
  const [other, setOther] = useState('');
  const { missing, assets, home } = data;
  const goalNames = (goals: readonly Goal[]) => goals.map((g) => t(`attribute_${g}`)).join(', ');
  const start = (label: string, next: DraftTarget) => (
    <button type="button" disabled={!home} onClick={() => setTarget(next)} aria-label={t('risks_for', { action: label, control: next.subject.name })} data-testid="draft-start">
      {label}
    </button>
  );
  const chosen = assets.find((a) => a.assetId === other);
  const open = missing.processes.filter((p) => p.risks === 0);
  return (
    <>
      {!home && (
        <p role="note" data-testid="missing-no-home">
          <Icon name="warning" /> {t('register_no_home')} <Link to="/risks?tab=method">{t('risk_method_heading')}</Link>
        </p>
      )}
      <section data-testid="missing-processes">
        <h2>{t('missing_processes_heading', { count: open.length })}</h2>
        <p>{t('missing_processes_intro')}</p>
        {data.processes.length === 0 ? (
          <p>
            {t('processes_empty')} <Link to="/processes">{t('processes_heading')}</Link>
          </p>
        ) : (
          missing.processes.length === 0 && <p>{t('missing_processes_none')}</p>
        )}
        <ul className="action-list">
          {missing.processes.map(({ process, goals, risks }) => (
            <li key={process.uuid} data-testid="missing-process" data-risks={risks}>
              <strong>
                {process.id} {process.name}
              </strong>{' '}
              <small>
                {goalNames(goals)} · {risks > 0 ? <>✓ {t('missing_risks', { count: risks })}</> : t('missing_none_yet')}
              </small>
              <div className="risk-more">{start(t(risks > 0 ? 'missing_more' : 'missing_start'), ofProcess(process, goals))}</div>
            </li>
          ))}
        </ul>
      </section>
      <section data-testid="missing-assets">
        <h2>{t('missing_assets_heading', { count: missing.assets.length })}</h2>
        <p>{t('missing_assets_intro')}</p>
        <ul className="action-list">
          {missing.assets.map(({ asset, why }) => (
            <li key={asset.assetId} data-testid="missing-asset" className="skip-offscreen">
              <strong>{asset.name}</strong> <small>{t(`missing_asset_${why}`)}</small>
              <div className="risk-more">{start(t('missing_start'), ofAsset(asset))}</div>
            </li>
          ))}
        </ul>
        {assets.length > 0 && (
          <div className="fields fields--bar">
            <Field label={t('missing_other_asset')} hint={t('missing_other_asset_hint')}>
              <select value={other} onChange={(e) => setOther(e.target.value)} data-testid="missing-other">
                <option value="">{t('ci_param_choice_placeholder')}</option>
                {assets.map((a) => (
                  <option key={a.assetId} value={a.assetId}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>
            {chosen && start(t('missing_start'), ofAsset(chosen))}
          </div>
        )}
      </section>
      <Modal open={target !== null} onClose={() => setTarget(null)} title={target ? t('draft_title', { name: target.subject.name }) : ''}>
        {target && home && (
          <DraftForm
            target={target}
            home={home}
            known={new Set(data.subjects.filter((s) => s.kind === target.subject.kind && s.id === target.subject.id).flatMap((s) => s.threats))}
            onDone={() => {
              setTarget(null);
              onChanged();
            }}
            onCancel={() => setTarget(null)}
          />
        )}
      </Modal>
    </>
  );
}
