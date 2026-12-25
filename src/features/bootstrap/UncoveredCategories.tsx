// Categories of BSI no asset has: their controls are in no SSP (ADR-0102 §3). Often right, but it should be a decision.
// Decision IDs: ADR-0102, ADR-0026.
import { Link } from 'react-router-dom';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import { getReadableHeadline } from '@/models/readableId';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export function UncoveredCategories({ categories }: { categories: readonly UncoveredCategory[] }) {
  const { t } = useI18n();
  if (categories.length === 0) return null;
  const controls = new Set(categories.flatMap((c) => c.controls));
  return (
    <section data-testid="bootstrap-uncovered">
      <h2>{t('bootstrap_uncovered_heading', { count: categories.length })}</h2>
      <p>
        {t('bootstrap_uncovered_intro', { count: controls.size })}{' '}
        <Link to="/assets">
          <Icon name="assets" /> {t('landing_feature_assets')}
        </Link>
      </p>
      {categories.map((c) => (
        <details key={c.title} data-testid="bootstrap-uncovered-category">
          <summary>
            {c.title} ({c.controls.length})
          </summary>
          <ul>
            {c.controls.map((control) => (
              <li key={control.id}>{getReadableHeadline(control)}</li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
