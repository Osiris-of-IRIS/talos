// Catalog read page (ADR-0047 §5, amends ADR-0008): Metadata · Groups · Controls · Back-Matter.
// Read-only; the Stand-der-Technik-Viewer hand-off stays in the header. Unopened tabs are not
// rendered (large catalogs, e.g. Grundschutz++ ≈ 1,000 controls). Decision IDs: ADR-0047, ADR-0008,
// ADR-0016, ADR-0038.
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import { ArtifactPage, ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { indexCatalogControls, uniqueCatalogControlEntries } from '@/data/catalogResolution';
import { controlMatchesSearch } from '@/models/controlDisplay';
import { viewerHref } from '@/config';
import type { Catalog, CatalogGroup } from '@/models/catalog';
import type { Control } from '@/models/control';

function ControlTree({ controls }: { controls: Control[] | undefined }) {
  if (!controls?.length) return null;
  return (
    <ul>
      {controls.map((c) => (
        <li key={c.id} data-testid="catalog-group-control">
          <ControlDisplay control={c} full />
          <ControlTree controls={c.controls} />
        </li>
      ))}
    </ul>
  );
}

function GroupTree({
  groups,
  path,
  expanded,
}: {
  groups: CatalogGroup[];
  path: string;
  expanded: ReturnType<typeof useExpandedSet>;
}) {
  const { t } = useI18n();
  return (
    <>
      {groups.map((g, i) => {
        const key = `${path}/${g.id ?? i}`;
        const isOpen = expanded.isExpanded(key);
        return (
          <section key={key} className="collapsible-section" data-testid="catalog-group">
            <button
              type="button"
              className="collapsible-toggle"
              data-testid="catalog-group-toggle"
              aria-expanded={isOpen}
              onClick={() => expanded.toggle(key)}
            >
              {isOpen ? '▾' : '▸'} {g.id && <code>{g.id}</code>} <MarkupView value={g.title} />{' '}
              <small>
                ·{' '}
                {t('catalog_group_counts', {
                  controls: g.controls?.length ?? 0,
                  groups: g.groups?.length ?? 0,
                })}
              </small>
            </button>
            {isOpen && (
              <div className="collapsible-body">
                <ControlTree controls={g.controls} />
                {g.groups?.length ? (
                  <GroupTree groups={g.groups} path={key} expanded={expanded} />
                ) : null}
              </div>
            )}
          </section>
        );
      })}
    </>
  );
}

function GroupsTab({ catalog }: { catalog: Catalog }) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  if (!catalog.groups?.length) return <EmptyTab>{t('catalog_groups_empty')}</EmptyTab>;
  return <GroupTree groups={catalog.groups} path="" expanded={expanded} />;
}

function ControlsTab({ entries }: { entries: [string, Control][] }) {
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
          render: () => <GroupsTab catalog={catalog} />,
        },
        {
          id: 'controls',
          label: t('tab_controls'),
          count: entries.length,
          render: () => <ControlsTab entries={entries} />,
        },
      ]}
    />
  );
}
