// Mapping collection read page (ADR-0047 tabs): the mapped controls by name with search and relationship
// filter, the controls without counterpart, how the mapping was made. Decision IDs: ADR-0071, ADR-0047, ADR-0073 (coverage).
import { memo, useDeferredValue, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  resolveMappings,
  rowMatches,
  type MappedItem,
  type MappingRow,
  type MappingSide,
  type ResolvedMapping,
} from '@/data/mappingResolution';
import { ArtifactNotFound, ArtifactPage } from '@/features/shared/artifactPage/ArtifactPage';
import { EmptyTab } from '@/features/shared/artifactPage/ArtifactTabs';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { ControlRef } from '@/features/shared/ControlRef';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import type { MappingCollection, MappingFacts } from '@/models/mappingCollection';
import { CollapsibleSection } from '@/shared/CollapsibleSection';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { useExpandedSet } from '@/shared/useExpandedSet';
import { CoverageTab } from './CoverageTab';
import { StarchartLink } from '@/features/starchart/StarchartLink';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { relationshipName } from './relationshipName';

type T = ReturnType<typeof useI18n>['t'];

function Side({ side }: { side: MappingSide }) {
  if (!side.uuid) return <strong>{side.name}</strong>;
  return (
    <Link to={`/${side.kind === 'profile' ? 'profiles' : 'catalogs'}/${side.uuid}`}>
      <strong>{side.name}</strong>
    </Link>
  );
}

const Item = ({ item, known, t }: { item: MappedItem; known: boolean; t: T }) => (
  <div data-testid={item.foundBy === 'label' ? 'mapping-by-label' : undefined}>
    {item.control || item.name === item.idRef ? (
      <ControlRef reference={item.idRef} control={item.control} lookedUp={known} />
    ) : (
      <span title={item.idRef}>{item.name}</span>
    )}
    {item.control && (
      <>
        {' '}
        <MarkupView value={item.control.title} />
      </>
    )}
    {item.foundBy === 'label' && <small> <Icon name="warning" /> {t('mapping_by_label')}</small>}
  </div>
);

const Row = memo(function Row({
  row,
  source,
  target,
  t,
}: {
  row: MappingRow;
  source: MappingSide;
  target: MappingSide;
  t: T;
}) {
  return (
    <tr data-testid="mapping-row">
      <td>
        {row.sources.map((s, i) => (
          <Item key={i} item={s} known={!!source.uuid} t={t} />
        ))}
      </td>
      <td>{relationshipName(t, row.relationship)}</td>
      <td>
        {row.targets.map((x, i) => (
          <Item key={i} item={x} known={!!target.uuid} t={t} />
        ))}
        {row.remarks && <MarkupView value={row.remarks} multiline />}
      </td>
    </tr>
  );
});

function Facts({ facts }: { facts: MappingFacts }) {
  const { t } = useI18n();
  const entries = [
    [t('mapping_method'), facts.method],
    [t('mapping_rationale'), facts.matchingRationale],
    [t('mapping_status'), facts.status],
  ].filter(([, value]) => value);
  return <>{entries.map(([label, value]) => `${label}: ${value}`).join(' · ')}</>;
}

function MappingsTab({ uuid, title, mappings }: { uuid: string; title: string; mappings: ResolvedMapping[] }) {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? ''); // links from the catalog page (ADR-0073 §2)
  const [relationship, setRelationship] = useState('');
  const needle = useDeferredValue(query.trim().toLowerCase());
  const relationships = useMemo(
    () => [...new Set(mappings.flatMap((m) => m.rows.map((r) => r.relationship)))],
    [mappings],
  );
  const shown = useMemo(
    () =>
      mappings.map((m) =>
        m.rows.filter(
          (r) =>
            (!relationship || r.relationship === relationship) &&
            (!needle || rowMatches(r, needle)),
        ),
      ),
    [mappings, relationship, needle],
  );
  const count = shown.reduce((n, rows) => n + rows.length, 0);
  const total = mappings.reduce((n, m) => n + m.rows.length, 0);
  return (
    <>
      <p>
        <StarchartLink mappings={[uuid]} from={title} testId="mapping-starchart">
          {t('starchart_open_mapping')}
        </StarchartLink>
      </p>
      <div className="fields fields--bar">
        <Field label={t('mapping_search')}>
          <input
            type="search"
            data-testid="mapping-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Field>
        <Field label={t('mapping_relationship')}>
          <select
            data-testid="mapping-relationship"
            value={relationship}
            onChange={(e) => setRelationship(e.target.value)}
          >
            <option value="">{t('mapping_relationship_all')}</option>
            {relationships.map((r) => (
              <option key={r} value={r}>
                {relationshipName(t, r)}
              </option>
            ))}
          </select>
        </Field>
        <small role="status">
          {t('mapping_rows_shown', { shown: String(count), total: String(total) })}
        </small>
      </div>
      {count === 0 && <p data-testid="mapping-no-match">{t('mapping_no_match')}</p>}
      {mappings.map((m, i) =>
        shown[i]!.length === 0 ? null : (
          <section key={m.mapping.uuid}>
            <h3 data-testid="mapping-sides">
              <Side side={m.source} /> → <Side side={m.target} />
            </h3>
            <p>
              <small>
                <Facts facts={m.mapping} />
              </small>
            </p>
            <MarkupView value={m.mapping.mappingDescription} multiline />
            <MarkupView value={m.mapping.remarks} multiline />
            <table className="mapping-table">
              <thead>
                <tr>
                  <th>{t('mapping_col_source')}</th>
                  <th>{t('mapping_relationship')}</th>
                  <th>{t('mapping_col_target')}</th>
                </tr>
              </thead>
              <tbody>
                {shown[i]!.map((row) => (
                  <Row key={row.uuid} row={row} source={m.source} target={m.target} t={t} />
                ))}
              </tbody>
            </table>
          </section>
        ),
      )}
    </>
  );
}

interface Gap {
  key: string;
  side: MappingSide;
  other: MappingSide;
  items: MappedItem[];
}

const gapsOf = (mappings: ResolvedMapping[]): Gap[] =>
  mappings
    .flatMap((m, i) => [
      { key: `source-${i}`, side: m.source, other: m.target, items: m.unmappedSources },
      { key: `target-${i}`, side: m.target, other: m.source, items: m.unmappedTargets },
    ])
    .filter((g) => g.items.length > 0);

function GapsTab({ gaps }: { gaps: Gap[] }) {
  const { t } = useI18n();
  const expanded = useExpandedSet();
  if (gaps.length === 0) return <EmptyTab>{t('mapping_gap_none')}</EmptyTab>;
  return gaps.map((g) => (
    <CollapsibleSection
      key={g.key}
      testId={`mapping-gap-${g.key}`}
      isOpen={expanded.isExpanded(g.key)}
      onToggle={() => expanded.toggle(g.key)}
      summary={
        <>
          {t('mapping_gap_summary', { name: g.side.name, count: String(g.items.length) })}{' '}
          <small>↔ {g.other.name}</small>
        </>
      }
    >
      {g.items.map((item, i) => (
        <Item key={i} item={item} known={!!g.side.uuid} t={t} />
      ))}
    </CollapsibleSection>
  ));
}

export function MappingDetailPage() {
  const { t } = useI18n();
  const { uuid = '' } = useParams();
  const { record, reload } = useArtifactRecord<MappingCollection>('mappingCollection', uuid);
  // Built again when a catalog the mapping names was imported or chosen on this page.
  const [refreshKey, setRefreshKey] = useState(0);
  const index = useCatalogIndex(refreshKey);
  const mappings = useMemo(
    () => (record && index ? resolveMappings(record.artifact, index) : null),
    [record, index],
  );
  const gaps = useMemo(() => gapsOf(mappings ?? []), [mappings]);

  if (record === null) {
    return (
      <ArtifactNotFound
        listPath="/mappings"
        listLabel={t('landing_feature_mappings')}
        message={t('mapping_not_found')}
        testId="mapping-not-found"
      />
    );
  }
  if (record === undefined || !index || !mappings) return <main>{t('common_loading')}</main>;
  const provenance = record.artifact.provenance ?? {};
  return (
    <ArtifactPage
      type="mappingCollection"
      record={record}
      testId="mapping-detail"
      listPath="/mappings"
      listLabel={t('landing_feature_mappings')}
      onUpdated={() => {
        setRefreshKey((k) => k + 1);
        reload();
      }}
      tabs={[
        {
          id: 'mappings',
          label: t('tab_mappings'),
          count: mappings.reduce((n, m) => n + m.rows.length, 0),
          render: () => <MappingsTab uuid={uuid} title={record.artifact.metadata.title} mappings={mappings} />,
        },
        {
          id: 'coverage',
          label: t('tab_coverage'),
          render: () => <CoverageTab collection={record.artifact} index={index} />,
        },
        {
          id: 'gaps',
          label: t('tab_gaps'),
          count: gaps.reduce((n, g) => n + g.items.length, 0),
          render: () => <GapsTab gaps={gaps} />,
        },
        {
          id: 'provenance',
          label: t('tab_provenance'),
          render: () => (
            <div data-testid="mapping-provenance">
              <p>
                <Facts facts={provenance} />
              </p>
              <MarkupView value={provenance.mappingDescription} multiline />
              <MarkupView value={provenance.remarks} multiline />
            </div>
          ),
        },
      ]}
    />
  );
}
