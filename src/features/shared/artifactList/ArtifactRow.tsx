// A row of a document list (ADR-0077): title, what needs attention or tells it apart, progress, last change, and a menu.
// Decision IDs: ADR-0077, ADR-0040, ADR-0043, ADR-0045, ADR-0046.
import { memo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { keywordsOf } from '@/data/assessmentTags';
import type { StoredArtifact } from '@/data/db';
import type { ComplianceReport } from '@/models/compliance';
import { getDocumentLanguage } from '@/models/documentProps';
import type { OscalArtifact } from '@/models/oscalBase';
import { formatVersionDate } from '@/models/publishedVersion';
import { useI18n } from '@/shared/i18n';
import { Popover } from '@/shared/Popover';
import { ComplianceBadge } from '../compliance/ComplianceBadge';
import { IdentityBadge } from '../identity/IdentityBadge';
import { PublishedVersionNote } from '../identity/PublishedVersionNote';
import { LanguageNote } from '../LanguageNote';
import { Icon } from '@/shared/icon/Icon';

export interface RowContent {
  progress?: ReactNode;
  /** Before the badges every document can have. */
  facts?: ReactNode;
  /** The audit runs it belongs to. */
  showRuns?: boolean;
  /** Further entries of the menu. */
  menu?: ReactNode;
}

export type RowAction = 'toggle' | 'download' | 'delete';

interface Props {
  record: StoredArtifact<OscalArtifact>;
  name: string;
  to: string;
  contentOf?: (record: StoredArtifact<OscalArtifact>) => RowContent;
  compliance: ComplianceReport | undefined;
  /** Other versions of the same document. */
  others: readonly StoredArtifact<OscalArtifact>[] | undefined;
  selected: boolean;
  onAction: (action: RowAction, record: StoredArtifact<OscalArtifact>) => void;
}

/** Drawn again only when something of this row changes: a list can have hundreds. */
export const ArtifactRow = memo(function ArtifactRow({ record, name, to, contentOf, compliance, others, selected, onAction }: Props) {
  const content = contentOf?.(record) ?? {};
  const { t, language } = useI18n();
  const { metadata } = record.artifact;
  const { title, lastModified } = metadata;
  const date = formatVersionDate(lastModified, language);
  return (
    <li className="artifact-row" data-testid={`${name}-item`} data-type={record.type}>
      <input
        type="checkbox"
        checked={selected}
        onChange={() => onAction('toggle', record)}
        aria-label={t('bulk_select_item', { title })}
        data-testid={`${name}-select-item`}
      />
      <div className="artifact-row-main">
        <Link to={to} data-testid={`${name}-item-link`}>
          {title}
        </Link>
        <div className="artifact-row-facts">
          {content.facts}
          {content.showRuns &&
            keywordsOf(record).map((k) => (
              <small key={k} className="keyword-chip" data-testid={`${name}-keyword`}>
                <Icon name="tag" /> {k}
              </small>
            ))}
          {record.origin !== 'user' && <small data-testid="list-origin">{t(`list_origin_${record.origin}`)}</small>}
          <ComplianceBadge report={compliance} title={title} />
          <IdentityBadge record={record} others={others} />
          <PublishedVersionNote type={record.type} record={record} compact />
          <LanguageNote language={getDocumentLanguage(metadata.props)} compact />
        </div>
      </div>
      <div className="artifact-row-progress">{content.progress}</div>
      <div className="artifact-row-date">
        {/* A date that cannot be read comes back as it is written. */}
        {date && date !== lastModified && (
          <time dateTime={lastModified} title={t('list_last_change')} data-testid="list-date">
            <span className="sr-only">{t('list_last_change')}: </span>
            {date}
          </time>
        )}
      </div>
      <Popover name="list-menu" label={<Icon name="more" />} spoken={t('list_actions', { title })}>
        {(close) => {
          const entry = (label: ReactNode, action: () => void) => (
            <button
              type="button"
              className="popover-choice"
              onClick={() => {
                close();
                action();
              }}
            >
              {label}
            </button>
          );
          return (
            <>
              {content.menu}
              {entry(<><Icon name="download" /> {t('common_download')}</>, () => onAction('download', record))}
              {entry(
                <>
                  <span aria-hidden="true"><Icon name="delete" /></span> {t('common_delete')}
                </>,
                () => onAction('delete', record),
              )}
            </>
          );
        }}
      </Popover>
    </li>
  );
});
