// Catalog read page (ADR-0047 §5, amends ADR-0008): Metadata · Groups · Controls · Back-Matter.
// Read-only; the Stand-der-Technik-Viewer hand-off stays in the header. Unopened tabs are not
// rendered (large catalogs, e.g. Grundschutz++ ≈ 1,000 controls). Decision IDs: ADR-0047, ADR-0008,
// ADR-0016, ADR-0038, ADR-0070 (BSI's taxonomy on the groups), ADR-0073 (controls of other standards), ADR-0080 (star clusters), ADR-0097 (filter by BSI's attributes, in the address).
import { useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { practiceFocus } from '@/data/practices';
import { StarchartLink } from '@/features/starchart/StarchartLink';
import { groupStars } from '@/models/groupStars';
import type { PracticeFocus } from '@/models/practice';
import { useI18n, type I18nContextValue } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { AttributeFilterBar } from '@/features/shared/controlFilter/AttributeFilterBar';
import { GroupHeading } from '@/features/shared/GroupHeading';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { indexCatalogControls, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { attributeFilterFrom, filterByAttributes, withAttributeFilter, type AttributeFilter } from '@/models/controlAttributes';
import { controlMatchesSearch } from '@/models/controlDisplay';
import { groupPaths, matchesTaxonomy, type Taxonomy } from '@/models/taxonomy';
import { TaxonomyBadges, TaxonomyFilter, TaxonomyPaths } from './CatalogTaxonomy';
import { RelatedControls } from './RelatedControls';
import { useCatalogRelations, type CatalogRelations } from './useCatalogRelations';
import { GroupStars } from './GroupStars';
import { scaleFor } from './starScale';
import { useTaxonomy } from './useTaxonomy';
import { viewerHref } from '@/config';
import type { Catalog, CatalogGroup } from '@/models/catalog';
import type { Control } from '@/models/control';
import { Field } from '@/shared/form/Field';
import '@/shared/skipOffscreen.css';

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

/** "35 controls in 12 subgroups, 2 withdrawn" */
function sizeText(stars: readonly boolean[], groups: number, t: I18nContextValue['t']): string {
  const count = (key: string, n: number) => t(n === 1 ? `${key}_one` : key, { count: n });
  const withdrawn = stars.filter((active) => !active).length;
  const controls = stars.length === 0 ? t('ring_no_controls') : count('catalog_group_controls', stars.length);
  return [
    groups > 0 ? `${controls} ${count('catalog_group_in_subgroups', groups)}` : controls,
    ...(withdrawn > 0 ? [t('catalog_group_withdrawn', { count: withdrawn })] : []),
  ].join(', ');
}

function GroupTree({
  groups,
  path,
  expanded,
  taxonomy,
  relations,
  scale,
  focus: inherited,
}: {
  groups: CatalogGroup[];
  path: string;
  /** Of the star clusters; absent for the top level, which sets it. */
  scale?: number;
  /** Of the practice these groups belong to. */
  focus?: PracticeFocus;
  /** Top level only: BSI maps no groups below it. */
  taxonomy?: Taxonomy;
  relations?: CatalogRelations;
  expanded: ReturnType<typeof useExpandedSet>;
}) {
  const { t } = useI18n();
  const stars = useMemo(() => groups.map(groupStars), [groups]);
  const largest = Math.max(0, ...stars.map((s) => s.length));
  const unit = scale ?? scaleFor(largest);
  return (
    <>
      {groups.map((g, i) => {
        const focus = inherited ?? practiceFocus(g);
        const key = `${path}/${g.id ?? i}`;
        const isOpen = expanded.isExpanded(key);
        const paths = taxonomy && groupPaths(taxonomy, g);
        return (
          <section key={key} className="collapsible-section" data-testid="catalog-group">
            <button
              type="button"
              className="collapsible-toggle group-toggle"
              data-testid="catalog-group-toggle"
              aria-expanded={isOpen}
              onClick={() => expanded.toggle(key)}
            >
              {isOpen ? '▾' : '▸'}
              <GroupStars stars={stars[i]!} scale={unit} largest={largest} focus={focus} />
              <span>
                <GroupHeading group={g} /> <small>· {sizeText(stars[i]!, g.groups?.length ?? 0, t)}</small>{' '}
                {!inherited && focus && <small>· {t(`practice_${focus}`)}</small>} {taxonomy && <TaxonomyBadges paths={paths} />}
              </span>
            </button>
            {isOpen && (
              <div className="collapsible-body">
                {paths && <TaxonomyPaths paths={paths} />}
                <ControlTree controls={g.controls} relations={relations} />
                {g.groups?.length ? (
                  <GroupTree groups={g.groups} path={key} expanded={expanded} relations={relations} scale={unit} focus={focus} />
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
  const [searchParams, setSearchParams] = useSearchParams();
  const attributes = attributeFilterFrom(searchParams);
  // Replaces: "back" leaves the page instead of taking back one tick after the other.
  const setAttributes = (next: AttributeFilter) => setSearchParams((params) => withAttributeFilter(params, next), { replace: true });
  if (entries.length === 0) return <EmptyTab>{t('catalog_controls_none')}</EmptyTab>;
  const result = filterByAttributes(entries.filter(([id, c]) => controlMatchesSearch(id, c, filter)), attributes);
  const rows = result.shown;
  return (
    <>
      <Field label={t('control_checklist_filter_label')}>
        <input
          type="search"
          aria-label={t('control_checklist_filter_aria')}
          data-testid="catalog-control-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      </Field>
      <AttributeFilterBar entries={entries} filter={attributes} onChange={setAttributes} result={result} />
      <p role="status" data-testid="catalog-controls-shown">
        {rows.length < entries.length && t('controls_shown', { count: rows.length, total: entries.length })}
      </p>
      <ul>
        {rows.map(([id, c]) => (
          <li key={id} data-testid="catalog-control">
            <div className="skip-offscreen">
              <ControlDisplay control={c} full />
              <RelatedControls control={c} relations={relations} />
            </div>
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
          {entries.length > 0 && <StarchartLink documents={[record.uuid]} from={catalog.metadata.title} />}{' '}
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
