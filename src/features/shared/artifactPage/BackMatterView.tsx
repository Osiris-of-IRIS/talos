// Read-only view of an OSCAL `back-matter` — the last tab of every artifact page (ADR-0047 §4).
// rlinks are neutral underlined links opening in a new tab (ADR-0010). Decision IDs: ADR-0047,
// ADR-0015, ADR-0009, ADR-0012, ADR-0111 (an entry leads to the document of the workspace it names).
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { Link } from 'react-router-dom';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact } from '@/models/oscalBase';
import { DOCUMENT_ICON, documentPath } from '../documentPath';
import { useBackMatterTargets } from './useBackMatterTargets';
import { PropsTable } from './MetadataView';
import { base64ByteSize } from '@/models/backMatter';
import { Icon } from '@/shared/icon/Icon';

function DocumentLink({ target }: { target: StoredArtifact }) {
  const { t } = useI18n();
  return (
    <p data-testid="back-matter-document">
      {t('bmv_in_workspace')} <Icon name={DOCUMENT_ICON[target.type]} /> <Link to={documentPath(target.type, target.uuid)}>{(target.artifact as OscalArtifact).metadata.title}</Link>{' '}
      <small>({t(`document_type_${target.type}`)})</small>
    </p>
  );
}

export function BackMatterView({ record }: { record: StoredArtifact }) {
  const { t } = useI18n();
  const targets = useBackMatterTargets(record);
  const resources = (record.artifact as OscalArtifact).backMatter?.resources ?? [];
  if (resources.length === 0) {
    return (
      <p className="tab-empty" data-testid="back-matter-empty">
        <Icon name="empty" /> {t('bmv_empty')}
      </p>
    );
  }
  return (
    <ul data-testid="back-matter-view">
      {resources.map((r) => (
        <li key={r.uuid} className="collapsible-section" data-testid="back-matter-resource">
          <div className="collapsible-body">
            <strong>{r.title ? <MarkupView value={r.title} /> : <code>{r.uuid}</code>}</strong>
            <br />
            <small>uuid {r.uuid}</small>
            {targets.has(r.uuid) && <DocumentLink target={targets.get(r.uuid)!} />}
            {r.description && (
              <MarkupView value={r.description} multiline label={t('common_description')} />
            )}
            {(r.documentIds ?? []).length > 0 && (
              <p>
                <small>
                  {t('mdv_document_ids')}: {r.documentIds!.map((d) => d.identifier).join(', ')}
                </small>
              </p>
            )}
            {(r.rlinks ?? []).length > 0 && (
              <ul>
                {r.rlinks!.map((l, i) => (
                  <li key={`${l.href}|${i}`}>
                    <Icon name="link" />{' '}
                    <a href={l.href} target="_blank" rel="noopener noreferrer">
                      {l.href}
                    </a>
                    {l.mediaType && <small> ({l.mediaType})</small>}
                  </li>
                ))}
              </ul>
            )}
            {r.base64 && (
              <p data-testid="back-matter-base64">
                <Icon name="attachment" /> {r.base64.filename ?? t('bmv_embedded_file')}
                {r.base64.mediaType && <> · {r.base64.mediaType}</>} ·{' '}
                {t('bmv_bytes', { count: base64ByteSize(r.base64.value) })}
              </p>
            )}
            {r.citation && (
              <p>
                <small>
                  {t('bmv_citation')}: <MarkupView value={r.citation.text} />
                </small>
              </p>
            )}
            {(r.props ?? []).length > 0 && <PropsTable props={r.props!} />}
            {r.remarks && (
              <div>
                <small>
                  <Icon name="remarks" /> <MarkupView value={r.remarks} multiline label={t('md_remarks_label')} />
                </small>
              </div>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
