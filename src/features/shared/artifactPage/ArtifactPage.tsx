// Common read page of an OSCAL artifact (ADR-0047 §1): shared header + <ArtifactTabs> with the
// read-only Metadata and Back-Matter views. Decision IDs: ADR-0047, ADR-0040, ADR-0043, ADR-0045, ADR-0046, ADR-0061, ADR-0064, ADR-0066, ADR-0078.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { useUserSettings } from '@/shared/useUserSettings';
import { useExportDownload } from '@/features/shared/compliance/useExportDownload';
import { useRecordCompliance } from '@/features/shared/compliance/useCompliance';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { LanguageNote } from '@/features/shared/LanguageNote';
import { PublishedVersionNote } from '@/features/shared/identity/PublishedVersionNote';
import { DocumentIdentity } from '@/features/shared/identity/DocumentIdentity';
import { getDocumentLanguage } from '@/models/documentProps';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import type { TabItem } from '@/shared/Tabs';
import { FindingsPanel } from '@/features/shared/bsiRules/FindingsPanel';
import { OpenReferences } from '@/features/shared/references/OpenReferences';
import { Icon } from '@/shared/icon/Icon';
import { DOCUMENT_ICON } from '../documentPath';
import { ArtifactTabs } from './ArtifactTabs';
import { MetadataView } from './MetadataView';
import { BackMatterView } from './BackMatterView';

/** Library-published types (ADR-0046) show "newer version published". */
const PUBLISHED_TYPES: OscalArtifactType[] = ['catalog', 'profile', 'componentDefinition', 'mappingCollection'];

/** Types whose open references are listed above the tabs (ADR-0064 §2); profiles and SSPs show theirs on
 * the tab concerned. */
const OPEN_REFERENCE_TYPES: OscalArtifactType[] = [
  'componentDefinition',
  'assessmentPlan',
  'assessmentResults',
  'planOfActionAndMilestones',
  'mappingCollection',
];

interface Props<T extends OscalArtifact> {
  type: OscalArtifactType;
  record: StoredArtifact<T>;
  testId: string;
  listPath: string;
  listLabel: string;
  /** Omit for read-only types (catalogs, mappings) and library records. */
  editPath?: string;
  editTestId?: string;
  /** Extra header actions (e.g. the catalog's viewer hand-off). */
  actions?: ReactNode;
  /** How the document stands, above warnings and tabs (ADR-0078). */
  summary?: ReactNode;
  /** Warnings shown above the tabs (e.g. unresolved references). */
  banner?: ReactNode;
  tabs: TabItem[];
  onUpdated?: () => void;
}

export function ArtifactPage<T extends OscalArtifact>({
  type,
  record,
  testId,
  listPath,
  listLabel,
  editPath,
  editTestId,
  actions,
  summary,
  banner,
  tabs,
  onUpdated,
}: Props<T>) {
  const { t } = useI18n();
  const { requestDownload, dialog } = useExportDownload();
  const compliance = useRecordCompliance(record);
  const artifact = record.artifact;
  const md = artifact.metadata;
  // BSI's rules, checked against the file as it was imported (ADR-0061); for OSCAL experts (ADR-0066).
  const { expert } = useUserSettings();
  const bsiCheck = expert.showOscalDetails ? record.bsiCheck : undefined;
  const editable = !!editPath && record.origin !== 'library';

  return (
    <main data-testid={testId}>
      <p>
        <Link to={listPath}>← {listLabel}</Link>
      </p>
      <h1>
        <Icon name={DOCUMENT_ICON[type]} /> <MarkupView value={md.title} label={t('md_title_label')} />
      </h1>
      <DocumentIdentity artifact={artifact} origin={record.origin} />
      <p className="artifact-actions">
        {editable && (
          <>
            <Link to={editPath} data-testid={editTestId ?? 'artifact-edit'}>
              <Icon name="edit" /> {t('common_edit')}
            </Link>{' '}
          </>
        )}
        <button
          type="button"
          data-testid="download-artifact"
          onClick={() => void requestDownload(record)}
        >
          <Icon name="download" /> {t('common_download')}
        </button>{' '}
        {actions}
        <ComplianceBadge report={compliance} title={md.title} />
      </p>
      <LanguageNote language={getDocumentLanguage(md.props)} />
      {PUBLISHED_TYPES.includes(type) && (
        <PublishedVersionNote type={type} record={record} onUpdated={onUpdated} />
      )}
      {dialog}
      {summary}
      {banner}
      {OPEN_REFERENCE_TYPES.includes(type) && record.origin !== 'library' && (
        <OpenReferences record={record} onChanged={() => onUpdated?.()} />
      )}
      <ArtifactTabs
        type={type}
        metadata={() => <MetadataView metadata={md} backMatter={(record.artifact as OscalArtifact).backMatter} uuid={record.versionUuid ?? record.uuid} origin={record.origin} />}
        tabs={
          bsiCheck
            ? [
                ...tabs,
                {
                  id: 'bsi-rules',
                  label: t('tab_bsi_rules'),
                  count: bsiCheck.findings.length,
                  render: () => (
                    <>
                      <p>{t('bsi_rules_tab_intro')}</p>
                      <FindingsPanel key={bsiCheck.checkedAt} check={bsiCheck} />
                    </>
                  ),
                },
              ]
            : tabs
        }
        backMatter={() => <BackMatterView backMatter={artifact.backMatter} />}
        backMatterCount={artifact.backMatter?.resources?.length ?? 0}
      />
    </main>
  );
}

/** Not-found state shared by read pages and editors. */
export function ArtifactNotFound({
  listPath,
  listLabel,
  message,
  testId,
}: {
  listPath: string;
  listLabel: string;
  message: string;
  testId?: string;
}) {
  return (
    <main>
      <p>
        <Link to={listPath}>← {listLabel}</Link>
      </p>
      <p role="alert" data-testid={testId ?? 'artifact-not-found'}>
        {message}
      </p>
    </main>
  );
}
