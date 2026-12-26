// The asset list with search and filters, all in the address (ADR-0106 §4). Bulk actions take what the filter shows, also what is not drawn yet.
// Decision IDs: ADR-0026, ADR-0027, ADR-0031, ADR-0079, ADR-0106.
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { downloadAssetsAsCsv } from '@/data/bulkExport';
import { BulkActionsBar } from '@/features/shared/BulkActionsBar';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';
import { assetOptions, filterAssets, NOBODY, type AssetFilter } from '@/models/assetFilter';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { PARAMS } from './filterParams';
import { useAssetsStore } from './store';
import './assetFilter.css';

const PAGE = 25;
const CHOICES = [
  ['type', 'assets_table_col_type', 'assets_filter_no_type'],
  ['need', 'assets_table_col_sensitivity', 'assets_filter_no_need'],
  ['responsible', 'resp_heading', 'assets_filter_nobody'],
] as const;

export function AssetsTab() {
  const { t } = useI18n();
  const { assets, assetTypes, selected, clear, toggleSelected, selectAll, removeMany } = useAssetsStore();
  const [params, setParams] = useSearchParams();
  const only = params.get('asset');
  const filter: AssetFilter = { text: params.get('q') ?? '', type: params.get('type') ?? '', need: params.get('need') ?? '', responsible: params.get('responsible') ?? '' };
  const { text, type, need, responsible } = filter;
  const typeName = useMemo(() => {
    const titles = new Map(assetTypes.map((at) => [at.uuid, at.title]));
    return (id: string) => titles.get(id) ?? id;
  }, [assetTypes]);
  const options = useMemo(() => assetOptions(assets, typeName), [assets, typeName]);
  const found = useMemo(
    () => (only ? assets.filter((a) => a.assetId === only) : filterAssets(assets, { text, type, need, responsible }, typeName)),
    [assets, only, text, type, need, responsible, typeName],
  );
  // Another filter begins at the top again.
  const asked = [only, text, type, need, responsible].join('\n');
  const [more, setMore] = useState({ asked, pages: 1 });
  const drawn = found.slice(0, PAGE * (more.asked === asked ? more.pages : 1));
  const filtered = Boolean(text || type || need || responsible);
  const chosen = found.filter((a) => selected.has(a.assetId));
  const allSelected = found.length > 0 && chosen.length === found.length;
  const withResponsible = assets.some((a) => a.responsible);

  /** An empty value takes the parameter out. Typing is no step to go back to. */
  const change = (values: Record<string, string>) =>
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        for (const [name, value] of Object.entries(values)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true },
    );

  if (assets.length === 0) {
    return (
      <p className="tab-empty">
        <Icon name="empty" /> {t('assets_empty')}
      </p>
    );
  }

  const selectAllBox = (testId: string, label?: string) => (
    <input type="checkbox" checked={allSelected} onChange={() => selectAll(found.map((a) => a.assetId))} aria-label={label} data-testid={testId} />
  );
  return (
    <>
      <div className="button-row">
        <span data-testid="assets-count">{t('assets_count', { count: String(assets.length), typeCount: String(assetTypes.length) })}</span>
        <Link to="/architecture" className="button-link" data-testid="assets-architecture">
          <Icon name="architecture" /> {t('assets_architecture')}
        </Link>
        <button type="button" onClick={() => globalThis.confirm(t('assets_clear_confirm')) && void clear()} data-testid="assets-clear">
          <Icon name="delete" /> {t('assets_clear_button')}
        </button>
      </div>

      {only ? (
        <p role="status" data-testid="assets-filter-banner">
          <Icon name="search" /> {t('assets_filter_showing', { assetId: only })}{' '}
          <button type="button" onClick={() => change({ asset: '' })} data-testid="assets-filter-clear">
            {t('assets_filter_show_all')}
          </button>
        </p>
      ) : (
        <>
          <div className="fields fields--bar asset-filter" role="search">
            <Field label={t('common_search')}>
              <input type="search" value={text} onChange={(e) => change({ q: e.target.value })} placeholder={t('assets_search_placeholder')} data-testid="assets-search" />
            </Field>
            {CHOICES.map(([name, label, none]) => {
              const value = filter[name];
              const offered = options[name];
              // With one value there is nothing to choose; one from an address is shown in any case.
              if (offered.length < 2 && !value) return null;
              return (
                <Field key={name} label={t(label)}>
                  <select value={value} onChange={(e) => change({ [PARAMS[name]]: e.target.value })} data-testid={`assets-filter-${name}`}>
                    <option value="">{t('assets_filter_any')}</option>
                    {value && !offered.some((o) => o.value === value) && <option value={value}>{value}</option>}
                    {offered.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.value === NOBODY ? t(none) : o.label} ({o.count})
                      </option>
                    ))}
                  </select>
                </Field>
              );
            })}
            {filtered && (
              <button type="button" onClick={() => change(Object.fromEntries(Object.values(PARAMS).map((p) => [p, ''])))} data-testid="assets-filter-reset">
                <Icon name="reset" /> {t('assets_filter_reset')}
              </button>
            )}
          </div>
          <p role="status" data-testid="assets-shown">
            {filtered ? t('assets_shown_found', { shown: drawn.length, found: found.length, total: assets.length }) : drawn.length < assets.length && t('assets_shown', { shown: drawn.length, total: assets.length })}
          </p>
        </>
      )}

      <BulkActionsBar
        count={chosen.length}
        downloadLabelKey="bulk_download_selected_csv"
        onDownload={() => downloadAssetsAsCsv(chosen, `assets-export-${Date.now()}.csv`)}
        onDelete={() => globalThis.confirm(t('bulk_delete_confirm', { count: String(chosen.length) })) && void removeMany(chosen.map((a) => a.assetId))}
        testIdPrefix="assets"
      />

      {found.length === 0 ? (
        <p className="tab-empty" data-testid="assets-no-match">
          <Icon name="empty" /> {t('assets_no_match')}
        </p>
      ) : (
        <StackableTable
          testId="assets-table"
          compact
          columns={[
            { spoken: t('bulk_select_all'), control: selectAllBox('assets-select-all', t('bulk_select_all')) },
            t('assets_table_col_name'),
            t('assets_table_col_type'),
            t('assets_table_col_sensitivity'),
            ...(withResponsible ? [t('resp_heading')] : []),
          ]}
          whenStacked={
            <label>
              {selectAllBox('assets-select-all-stacked')} {t('bulk_select_all')}
            </label>
          }
        >
          {drawn.map((a) => (
            <StackRow key={a.assetId} data-testid="assets-row">
              <StackCell>
                <input
                  type="checkbox"
                  checked={selected.has(a.assetId)}
                  onChange={() => toggleSelected(a.assetId)}
                  aria-label={t('bulk_select_item', { title: a.name })}
                  data-testid="assets-select-item"
                />
              </StackCell>
              <StackCell label={t('assets_table_col_name')}>{a.name}</StackCell>
              <StackCell label={t('assets_table_col_type')}>{typeName(a.assetType)}</StackCell>
              <StackCell label={t('assets_table_col_sensitivity')}>{a.securitySensitivityLevel}</StackCell>
              {withResponsible && <StackCell label={t('resp_heading')}>{a.responsible ?? '—'}</StackCell>}
            </StackRow>
          ))}
        </StackableTable>
      )}
      {drawn.length < found.length && (
        <p>
          <button type="button" onClick={() => setMore({ asked, pages: (more.asked === asked ? more.pages : 1) + 1 })} data-testid="assets-more">
            {t('assets_more', { count: Math.min(PAGE, found.length - drawn.length) })}
          </button>
        </p>
      )}
    </>
  );
}
