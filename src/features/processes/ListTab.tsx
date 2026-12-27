// The list of processes, in the order of work, and its CSV file. Decision IDs: ADR-0110, ADR-0106.
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { downloadBlob } from '@/data/fileIo';
import { importProcesses } from '@/data/processStore';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import type { Asset } from '@/models/asset';
import { GOALS, missingIn, parseProcessesCsv, serializeProcessesCsv, type BusinessProcess } from '@/models/businessProcess';
import { Field } from '@/shared/form/Field';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { useToast } from '@/shared/toast';
import { NeedApproval } from './NeedApproval';
import { NeedText } from './NeedText';
import '@/shared/skipOffscreen.css';

export function ListTab({ processes, assets }: { processes: readonly BusinessProcess[]; assets: readonly Asset[] }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const text = params.get('q') ?? '';
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = processes.filter((p) => {
    const all = [p.id, p.name, p.responsible, p.purpose].join('\n').toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const known = new Set(assets.map((a) => a.assetId));

  async function onFile(file: File | null) {
    if (!file) return;
    try {
      const { added, changed } = await importProcesses(parseProcessesCsv(await file.text()));
      showToast(t('processes_loaded', { added, changed }), 'success');
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
    }
  }
  return (
    <>
      <div className="button-row">
        <button type="button" onClick={() => void navigate('/processes/new')} data-testid="process-new">
          <Icon name="add" /> {t('processes_new')}
        </button>
        {processes.length > 0 && (
          <button type="button" onClick={() => downloadBlob(new Blob([serializeProcessesCsv(processes)], { type: 'text/csv' }), 'processes.csv')} data-testid="processes-download">
            <Icon name="download" /> {t('processes_download')}
          </button>
        )}
      </div>
      {processes.length === 0 ? (
        <p className="tab-empty" data-testid="processes-empty">
          <Icon name="empty" /> {t('processes_empty')}
        </p>
      ) : (
        <>
          <Field label={t('common_search')}>
            <input
              type="search"
              value={text}
              data-testid="processes-search"
              onChange={({ target: { value } }) =>
                setParams((before) => {
                  const next = new URLSearchParams(before);
                  if (value) next.set('q', value);
                  else next.delete('q');
                  return next;
                }, { replace: true })
              }
            />
          </Field>
          {found.length === 0 ? (
            <p role="status">{t('processes_no_match')}</p>
          ) : (
            <StackableTable testId="processes-table" compact="named" columns={[t('process_name'), t('process_order'), t('resp_heading'), ...GOALS.map((g) => t(`attribute_${g}`)), t('common_assets'), t('processes_col_missing')]}>
              {found.map((p) => {
                const missing = missingIn(p).map((m) => t(`process_missing_${m}`));
                const gone = p.assets.filter((id) => !known.has(id));
                return (
                  <StackRow key={p.uuid} data-testid="process-row">
                    <StackCell label={t('process_name')}>
                      <Link to={`/processes/${p.uuid}`}>
                        {p.id} {p.name}
                      </Link>
                    </StackCell>
                    <StackCell label={t('process_order')}>{p.order ?? '—'}</StackCell>
                    <StackCell label={t('resp_heading')}>{p.responsible || '—'}</StackCell>
                    {GOALS.map((g) => (
                      <StackCell key={g} label={t(`attribute_${g}`)}>
                        <NeedText need={p.needs[g]?.need} />
                      </StackCell>
                    ))}
                    <StackCell label={t('common_assets')}>{p.assets.length}</StackCell>
                    <StackCell label={t('processes_col_missing')}>
                      {[...missing, ...(gone.length > 0 ? [t('process_assets_gone', { ids: gone.join(', ') })] : [])].join(', ') || '—'}
                    </StackCell>
                  </StackRow>
                );
              })}
            </StackableTable>
          )}
        </>
      )}
      {processes.length > 0 && <NeedApproval processes={processes} />}
      <fieldset aria-describedby="processes-load-hint">
        <legend>{t('processes_file')}</legend>
        <p>
          <small id="processes-load-hint">{t('processes_load_hint')}</small>
        </p>
        <FileField label={t('processes_load')} accept=".csv,text/csv" file={null} onFile={(f) => void onFile(f)} dataTestId="processes-load" />
      </fieldset>
    </>
  );
}
