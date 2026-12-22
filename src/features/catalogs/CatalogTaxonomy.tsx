// BSI's taxonomy on the catalog read page (ADR-0070): the paths of the catalog and its top-level groups and
// a filter over the three levels. The names are BSI's, untranslated. Decision IDs: ADR-0070, ADR-0012.
import { useI18n } from '@/shared/i18n';
import { TAXONOMY_LEVELS, levelOptions, type Taxonomy, type TaxonomyPath } from '@/models/taxonomy';
import './catalogTaxonomy.css';

export function TaxonomyPaths({ paths }: { paths: readonly TaxonomyPath[] }) {
  return (
    <ul className="taxonomy-paths">
      {paths.map((p) => (
        <li key={p.join('|')} data-testid="taxonomy-path">
          {p.join(' › ')}
        </li>
      ))}
    </ul>
  );
}

/** A group's first levels, next to its name. */
export function TaxonomyBadges({ paths }: { paths: readonly TaxonomyPath[] | undefined }) {
  const { t } = useI18n();
  if (!paths) return <small data-testid="group-taxonomy-none">· {t('taxonomy_none')}</small>;
  return <small data-testid="group-taxonomy-l1">· {levelOptions(paths, []).join(', ')}</small>;
}

export function TaxonomyFilter({
  taxonomy,
  chosen,
  onChange,
  unmapped,
}: {
  taxonomy: Taxonomy;
  /** The chosen names, first level first. */
  chosen: readonly string[];
  onChange: (next: string[]) => void;
  /** Groups the filter hides because BSI has not mapped them. */
  unmapped: number;
}) {
  const { t } = useI18n();
  const paths = taxonomy.groups.flatMap((g) => g.paths);
  return (
    <section className="catalog-taxonomy" data-testid="catalog-taxonomy">
      <div role="group" aria-label={t('taxonomy_filter_label')} className="taxonomy-filter">
        <strong>{t('taxonomy_filter_label')}</strong>
        {Array.from({ length: TAXONOMY_LEVELS }, (_, i) => {
          const options = i <= chosen.length ? levelOptions(paths, chosen.slice(0, i)) : [];
          return (
            <select
              key={i}
              data-testid={`taxonomy-l${i + 1}`}
              aria-label={t('taxonomy_level_aria', { level: i + 1 })}
              value={chosen[i] ?? ''}
              disabled={options.length === 0}
              onChange={(e) => onChange([...chosen.slice(0, i), ...(e.target.value ? [e.target.value] : [])])}
            >
              <option value="">{t('taxonomy_level_all', { level: i + 1 })}</option>
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          );
        })}
      </div>
      {chosen.length > 0 && unmapped > 0 && (
        <p role="status" data-testid="taxonomy-unmapped">
          {t('taxonomy_unmapped_hidden', { count: unmapped })}
        </p>
      )}
      {taxonomy.catalogPaths.length > 0 && (
        <details>
          <summary>{t('taxonomy_catalog_summary', { count: taxonomy.catalogPaths.length })}</summary>
          <TaxonomyPaths paths={taxonomy.catalogPaths} />
        </details>
      )}
    </section>
  );
}
