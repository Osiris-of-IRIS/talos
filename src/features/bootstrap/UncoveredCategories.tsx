// Categories of BSI no asset has: their controls are in no SSP (ADR-0102 §3). Either an asset is missing, or somebody says why the category does
// not apply (ADR-0108). Decision IDs: ADR-0102, ADR-0108, ADR-0026.
import { useId } from 'react';
import { Link } from 'react-router-dom';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { ControlTitles } from '@/features/shared/categories/ControlTitles';
import { DecidedCategory } from '@/features/shared/categories/DecidedCategory';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import type { CategoryDecisionsState } from './useCategoryDecisions';

const label = ({ title, controls }: UncoveredCategory) => `${title} (${controls.length})`;

function Category({ category, state }: { category: UncoveredCategory; state?: CategoryDecisionsState }) {
  const { t } = useI18n();
  return (
    <li data-testid="bootstrap-uncovered-category">
      {state ? (
        <label>
          <input type="checkbox" checked={state.selected.has(category.uuid)} onChange={() => state.toggle(category)} /> {label(category)}
        </label>
      ) : (
        label(category)
      )}
      <details>
        <summary aria-label={t('categories_show_controls', { category: category.title })}>{t('categories_show')}</summary>
        <ControlTitles controls={category.controls} />
      </details>
    </li>
  );
}

function AssetsLink() {
  const { t } = useI18n();
  return (
    <Link to="/assets">
      <Icon name="assets" /> {t('landing_feature_assets')}
    </Link>
  );
}

export function UncoveredCategories({ state }: { state: CategoryDecisionsState }) {
  const { t } = useI18n();
  const missingId = useId();
  const { check, sspUuid, selected, reason, setReason, busy, save, takeBack } = state;
  const { open, information, decided, outdated } = check;
  if (sspUuid === undefined || open.length + information.length + decided.length + outdated.length === 0) return null;
  const count = new Set([...open, ...information].flatMap((c) => c.controls)).size;
  const missing = selected.size === 0 ? 'categories_missing_selection' : !reason.trim() ? 'categories_missing_reason' : undefined;
  return (
    <section data-testid="bootstrap-uncovered">
      {open.length + information.length > 0 && (
        <>
          <h2>{t('bootstrap_uncovered_heading', { count: open.length + information.length })}</h2>
          <p>
            {t('bootstrap_uncovered_intro', { count })} <AssetsLink />
          </p>
        </>
      )}
      {information.length > 0 && (
        <div data-testid="category-information">
          <p>
            <Icon name="warning" /> {t('categories_information')} <AssetsLink />
          </p>
          <ul className="category-list">
            {information.map((c) => (
              <Category key={c.uuid} category={c} />
            ))}
          </ul>
        </div>
      )}
      {open.length > 0 && (
        <>
          <p data-testid={sspUuid ? undefined : 'category-no-isms'}>{t(sspUuid ? 'categories_decide_hint' : 'categories_no_isms')}</p>
          <ul className="category-list">
            {open.map((c) => (
              <Category key={c.uuid} category={c} state={sspUuid ? state : undefined} />
            ))}
          </ul>
          {sspUuid && (
            <>
              <Field label={t('categories_reason')} hint={t('categories_reason_hint')}>
                <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="category-reason" />
              </Field>
              <button type="button" disabled={busy || Boolean(missing)} onClick={() => void save()} data-testid="category-save" aria-describedby={missing && missingId}>
                {t('categories_save')}
              </button>{' '}
              {missing && <small id={missingId}>{t(missing)}</small>}
            </>
          )}
        </>
      )}
      {outdated.length > 0 && (
        <div role="note" data-testid="category-outdated">
          <p>
            <Icon name="warning" /> {t('categories_outdated')}
          </p>
          <ul>
            {outdated.map((d) => (
              <li key={d.uuid}>
                <strong>{d.title}</strong>: {d.reason}{' '}
                <button type="button" disabled={busy} onClick={() => void takeBack(d.uuid)} aria-label={t('categories_take_back_one', { category: d.title })}>
                  {t('categories_take_back')}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {decided.length > 0 && (
        <details className="category-decided" data-testid="category-decided">
          <summary>{t('categories_decided', { count: decided.length })}</summary>
          <ul className="category-list">
            {decided.map((d) => (
              <DecidedCategory key={d.uuid} category={d} />
            ))}
          </ul>
          <Link to={`/ssps/${sspUuid}?tab=characteristics`}>{t('categories_change')}</Link>
        </details>
      )}
    </section>
  );
}
