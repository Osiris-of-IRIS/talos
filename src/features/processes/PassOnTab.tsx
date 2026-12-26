// What the need of the processes means for the assets, and for their SSPs: nothing changes until the user takes it over (ADR-0110 §4–§7).
// Decision IDs: ADR-0110, ADR-0106.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAssetsStore } from '@/features/assets/store';
import { DialogButtons } from '@/features/shared/DialogButtons';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import type { Asset } from '@/models/asset';
import type { InformationRating, ProcessData } from '@/models/businessProcess';
import { keepLower, keptAssets, needChanges, takeBackKept, withNeedChange, type NeedChange } from '@/models/needInheritance';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useGoalText } from './useGoalText';
import { sspsWithOtherNeed, updateNeedInSsps } from './needInSsps';
import '@/shared/skipOffscreen.css';

const KINDS = ['raise', 'lower', 'detail'] as const;

function ReasonForm({ count, known, onSave, onCancel }: { count: number; known: string; onSave: (reason: string) => void; onCancel: () => void }) {
  const { t } = useI18n();
  const [reason, setReason] = useState(known);
  useUnsavedChanges(reason, known);
  return (
    <>
      <p>{t('need_keep_intro', { count })}</p>
      <Field label={t('risk_accept_reason')}>
        <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="need-keep-reason" />
      </Field>
      <DialogButtons disabled={!reason.trim()} label={t('common_save')} onConfirm={() => onSave(reason)} onCancel={onCancel} />
    </>
  );
}

/** `assets` and `ratings`: looks again when one of them changed. */
function Ssps({ assets, ratings }: { assets: readonly Asset[]; ratings: readonly InformationRating[] }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [ssps, setSsps] = useState<{ uuid: string; title: string }[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    sspsWithOtherNeed().then((found) => current && setSsps(found), (e: unknown) => showToast(errorMessage(t, e), 'error'));
    return () => {
      current = false;
    };
  }, [assets, ratings, busy]); // eslint-disable-line react-hooks/exhaustive-deps
  if (ssps.length === 0) return null;
  async function update() {
    setBusy(true);
    try {
      showToast(t('need_ssps_updated', { count: await updateNeedInSsps() }), 'success');
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section data-testid="need-ssps">
      <h2>{t('need_ssps_heading', { count: ssps.length })}</h2>
      <p>{t('need_ssps_intro')}</p>
      <details>
        <summary>{t('need_ssps_show')}</summary>
        <ul>
          {ssps.map((s) => (
            <li key={s.uuid} className="skip-offscreen">
              <Link to={`/ssps/${s.uuid}`}>{s.title}</Link>
            </li>
          ))}
        </ul>
      </details>
      <button type="button" disabled={busy} onClick={() => void update()} data-testid="need-ssps-update">
        <Icon name="save" /> {t('need_ssps_update')}
      </button>
    </section>
  );
}

export function PassOnTab({ data: { processes, ratings }, assets }: { data: ProcessData; assets: readonly Asset[] }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const goalText = useGoalText();
  const saveAssets = useAssetsStore((s) => s.saveAssets);
  const changes = useMemo(() => needChanges(assets, processes), [assets, processes]);
  const kept = useMemo(() => keptAssets(assets, processes), [assets, processes]);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [keeping, setKeeping] = useState<NeedChange[] | null>(null);
  const nameOf = (id: string) => assets.find((a) => a.assetId === id)?.name ?? id;
  const chosen = changes.filter((c) => ticked.has(c.asset.assetId));
  const raised = chosen.filter((c) => c.kind === 'raise');
  const tick = (ids: string[], on: boolean) =>
    setTicked((before) => {
      const next = new Set(before);
      for (const id of ids) if (on) next.add(id); else next.delete(id);
      return next;
    });

  async function save(changed: Asset[]) {
    try {
      await saveAssets(changed);
      setTicked(new Set());
      setKeeping(null);
      showToast(t('need_saved', { count: changed.length }), 'success');
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }
  return (
    <>
      <p>{t('need_intro')}</p>
      {changes.length === 0 && (
        <p className="tab-empty" data-testid="need-nothing">
          <Icon name="confirm" /> {t(processes.length === 0 ? 'processes_empty' : 'need_nothing')}
        </p>
      )}
      {KINDS.map((kind) => {
        const own = changes.filter((c) => c.kind === kind);
        if (own.length === 0) return null;
        const ids = own.map((c) => c.asset.assetId);
        const all = ids.every((id) => ticked.has(id));
        const selectAll = (testId: string, label?: string) => <input type="checkbox" checked={all} aria-label={label} onChange={() => tick(ids, !all)} data-testid={testId} />;
        return (
          <section key={kind} data-testid={`need-${kind}`}>
            <h2>{t(`need_${kind}_heading`, { count: own.length })}</h2>
            <p>{t(`need_${kind}_intro`)}</p>
            <StackableTable
              testId={`need-${kind}-table`}
              compact
              columns={[{ spoken: t('bulk_select_all'), control: selectAll(`need-${kind}-all`, t('bulk_select_all')) }, t('common_asset'), t('assets_table_col_sensitivity'), t('need_col_from')]}
              whenStacked={<label>{selectAll(`need-${kind}-all-stacked`)} {t('bulk_select_all')}</label>}
            >
              {own.map(({ asset, needs, processes: from, via }) => (
                <StackRow key={asset.assetId} data-testid="need-row">
                  <StackCell>
                    <input type="checkbox" checked={ticked.has(asset.assetId)} onChange={(e) => tick([asset.assetId], e.target.checked)} aria-label={t('bulk_select_item', { title: asset.name })} data-testid="need-select" />
                  </StackCell>
                  <StackCell label={t('common_asset')}>{asset.name}</StackCell>
                  <StackCell label={t('assets_table_col_sensitivity')}>{goalText(needs)}</StackCell>
                  <StackCell label={t('need_col_from')}>{via ? t('need_via', { processes: from.join(', '), asset: nameOf(via) }) : from.join(', ')}</StackCell>
                </StackRow>
              ))}
            </StackableTable>
          </section>
        );
      })}
      {changes.length > 0 && (
        <p className="button-row">
          <button type="button" disabled={chosen.length === 0} onClick={() => void save(chosen.map(withNeedChange))} data-testid="need-apply">
            <Icon name="confirm" /> {t('need_apply', { count: chosen.length })}
          </button>
          <button type="button" disabled={raised.length === 0} onClick={() => setKeeping(raised)} data-testid="need-keep">
            {t('need_keep', { count: raised.length })}
          </button>
        </p>
      )}
      <Modal open={keeping !== null} onClose={() => setKeeping(null)} title={t('need_keep_title')}>
        {keeping && <ReasonForm count={keeping.length} known={keeping.length === 1 ? (keeping[0]!.asset.needReason ?? '') : ''} onSave={(reason) => void save(keeping.map((c) => keepLower(c, reason)))} onCancel={() => setKeeping(null)} />}
      </Modal>
      {kept.length > 0 && (
        <section data-testid="need-kept">
          <h2>{t('need_kept_heading', { count: kept.length })}</h2>
          <ul>
            {kept.map(({ asset, goals, reason }) => (
              <li key={asset.assetId}>
                <strong>{asset.name}</strong> ({goals.map((g) => t(`attribute_${g}`)).join(', ')}): {reason}{' '}
                <button type="button" onClick={() => void save([takeBackKept(asset)])} aria-label={t('need_kept_undo_for', { name: asset.name })} data-testid="need-kept-undo">
                  {t('need_kept_undo')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Ssps assets={assets} ratings={ratings} />
    </>
  );
}
