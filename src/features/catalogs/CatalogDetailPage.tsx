// Catalog read page (ADR-0047 §5, amends ADR-0008): Metadata · Groups · Controls · Back-Matter.
// Read-only; the Stand-der-Technik-Viewer hand-off stays in the header. Unopened tabs are not
// rendered (large catalogs, e.g. Grundschutz++ ≈ 1,000 controls). Decision IDs: ADR-0047, ADR-0008,
// ADR-0016, ADR-0038, ADR-0070 (BSI's taxonomy on the groups), ADR-0073 (controls of other standards).
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { GroupHeading } from '@/features/shared/GroupHeading';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { indexCatalogControls, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { controlMatchesSearch } from '@/models/controlDisplay';
import { groupPaths, matchesTaxonomy, type Taxonomy } from '@/models/taxonomy';
import { TaxonomyBadges, TaxonomyFilter, TaxonomyPaths } from './CatalogTaxonomy';
import { RelatedControls } from './RelatedControls';
import { useCatalogRelations, type CatalogRelations } from './useCatalogRelations';
import { useTaxonomy } from './useTaxonomy';
import { viewerHref } from '@/config';
import type { Catalog, CatalogGroup } from '@/models/catalog';
import type { Control } from '@/models/control';

function ControlTree({ controls, relations }: { controls: Control[] | undefined; relations?: CatalogRelations }) {
  if (!controls?.length) return null;
  return (
    <ul>
      {controls.map((c) => (
        <li key={c.id} data-testid="catalog-group-control">
          <ControlDisplay control={c} full />
          <RelatedControls control={c} relations={relations} />
          <ControlTree controls={c.controls} relations={relations} />
        </li>
      ))}
    </ul>
  );
}

function GroupTree({
  groups,
  path,
  expanded,
  taxonomy,
  relations,
}: {
  groups: CatalogGroup[];
  path: string;
  /** Top level only: BSI maps no groups below it. */
  taxonomy?: Taxonomy;
  relations?: CatalogRelations;
  expanded: ReturnType<typeof useExpandedSet>;
}) {
  const { t } = useI18n();
  return (
    <>
      {groups.map((g, i) => {
        const key = `${path}/${g.id ?? i}`;
        const isOpen = expanded.isExpanded(key);
        const paths = taxonomy && groupPaths(taxonomy, g);
        return (
          <section key={key} className="collapsible-section" data-testid="catalog-group">
            <button
              type="button"
              className="collapsible-toggle"
              data-testid="catalog-group-toggle"
              aria-expanded={isOpen}
              onClick={() => expanded.toggle(key)}
            >
              {isOpen ? '▾' : '▸'} <GroupHeading group={g} />{' '}
              <small>
                ·{' '}
                {t('catalog_group_counts', {
                  controls: g.controls?.length ?? 0,
                  groups: g.groups?.length ?? 0,
                })}
              </small>{' '}
              {taxonomy && <TaxonomyBadges paths={paths} />}
            </button>
            {isOpen && (
              <div className="collapsible-body">
                {paths && <TaxonomyPaths paths={paths} />}
                <ControlTree controls={g.controls} relations={relations} />
                {g.groups?.length ? (
                  <GroupTree groups={g.groups} path={key} expanded={expanded} relations={relations} />
                ) : null}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function GroupsTab({ catalog, relations }: { catalog: Catalog; relations?: CatalogRelations }) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  const taxonomy = useTaxonomy(catalog);
  const [chosen, setChosen] = useState<string[]>([]);
  if (!catalog.groups?.length) return <EmptyTab>{t('catalog_groups_empty')}</EmptyTab>;
  if (!taxonomy) return <GroupTree groups={catalog.groups} path="" expanded={expanded} relations={relations} />;
  const groups = catalog.groups.map((group) => ({ group, paths: groupPaths(taxonomy, group) }));
  const visible = groups.filter(({ paths }) => matchesTaxonomy(paths, chosen));
  return (
    <>
      <TaxonomyFilter
        taxonomy={taxonomy}
        chosen={chosen}
        onChange={setChosen}
        unmapped={groups.filter(({ paths }) => !paths).length}
      />
      <GroupTree groups={visible.map(({ group }) => group)} path="" expanded={expanded} taxonomy={taxonomy} relations={relations} />
    </>
  );
}

function ControlsTab({ entries, relations }: { entries: [string, Control][]; relations?: CatalogRelations }) {
  const { t } = useI18n();
  const [filter, setFilter] = useState('');
  if (entries.length === 0) return <EmptyTab>{t('catalog_controls_none')}</EmptyTab>;
  const rows = entries.filter(([id, c]) => controlMatchesSearch(id, c, filter));
  return (
    <>
      <label>
        {t('control_checklist_filter_label')}{' '}
        <input
          type="search"
          aria-label={t('control_checklist_filter_aria')}
          data-testid="catalog-control-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </label>
      <ul>
        {rows.map(([id, c]) => (
          <li key={id} data-testid="catalog-control">
            <ControlDisplay control={c} full />
            <RelatedControls control={c} relations={relations} />
          </li>
        ))}
      </ul>
      {rows.length === 0 && (
        <p className="tab-empty" data-testid="catalog-controls-empty">
          {t('control_checklist_empty')}
        </p>
      )}
    </>
  );
}

export function CatalogDetailPage() {
  const { uuid = '' } = useParams();
  const { t } = useI18n();
  const { record, reload } = useArtifactRecord<Catalog>('catalog', uuid);
  const entries = useMemo(
    () => (record ? uniqueCatalogControlEntries(indexCatalogControls(record.artifact)) : []),
    [record],
  );
  const relations = useCatalogRelations(uuid);

  if (record === undefined) return <main>{t('common_loading')}</main>;
  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/catalogs"
        listLabel={t('landing_feature_catalogs')}
        message={t('catalog_not_found')}
      />
    );
  }
  const catalog = record.artifact;
  const libraryPath = (record as { libraryPath?: string }).libraryPath;

  return (
    <ArtifactPage
      type="catalog"
      record={record}
      testId="catalog-detail"
      symbol="📘"
      listPath="/catalogs"
      listLabel={t('landing_feature_catalogs')}
      onUpdated={reload}
      actions={
        <>
          <a
            href={viewerHref(libraryPath)}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="catalog-viewer-link"
          >
            ≡ {t('catalog_view_in_viewer')}
          </a>{' '}
        </>
      }
      tabs={[
        {
          id: 'grouping',
          label: t('tab_groups'),
          count: catalog.groups?.length ?? 0,
          render: () => <GroupsTab catalog={catalog} relations={relations} />,
        },
        {
          id: 'controls',
          label: t('tab_controls'),
          count: entries.length,
          render: () => <ControlsTab entries={entries} relations={relations} />,
        },
      ]}
    />
  );
}
