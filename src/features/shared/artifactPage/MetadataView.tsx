// Read-only view of an OSCAL `metadata` block — the first tab of every artifact page (ADR-0047 §4).
// Markup fields go through <MarkupView> (XSS-safe, ADR-0009). Decision IDs: ADR-0047, ADR-0009,
// ADR-0012, ADR-0045, ADR-0046, ADR-0069, ADR-0078.
import { Fragment } from 'react';
import { MarkupView } from '@/shared/MarkupView';
import { useI18n } from '@/shared/i18n';
import { formatVersionDate } from '@/models/publishedVersion';
import { getDocumentKeywords, getDocumentLanguage } from '@/models/documentProps';
import { SCOPE_FIELDS, getReferenceCatalog, getReviewStatus, getScope } from '@/models/scopeProps';
import { ReviewStatus } from '@/features/shared/ScopeFields';
import type { Origin } from '@/data/db';
import type { BackMatter, Link, Metadata, Prop } from '@/models/oscalBase';
import { Icon } from '@/shared/icon/Icon';

export function PropsTable({ props, testId }: { props: Prop[]; testId?: string }) {
  const { t } = useI18n();
  return (
    <table data-testid={testId}>
      <thead>
        <tr>
          <th>{t('mdv_prop_name')}</th>
          <th>{t('mdv_prop_value')}</th>
          <th>{t('mdv_prop_ns')}</th>
        </tr>
      </thead>
      <tbody>
        {props.map((p, i) => (
          <tr key={`${p.ns ?? ''}|${p.name}|${i}`}>
            <td>
              <code>{p.name}</code>
            </td>
            <td>{p.value}</td>
            <td>
              <small>{p.ns ?? '—'}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function LinkList({ links, testId }: { links: Link[]; testId?: string }) {
  return (
    <ul data-testid={testId}>
      {links.map((l, i) => (
        <li key={`${l.href}|${i}`}>
          <Icon name="link" />{' '}
          <a href={l.href} target="_blank" rel="noopener noreferrer">
            {l.text ? <MarkupView value={l.text} /> : l.href}
          </a>
          {l.rel && <small> ({l.rel})</small>}
        </li>
      ))}
    </ul>
  );
}

/** `uuid`, `origin`, `backMatter`: of the document, for its own page. */
export function MetadataView({ metadata, uuid, origin, backMatter }: { metadata: Metadata; uuid?: string; origin?: Origin; backMatter?: BackMatter }) {
  const { t, language } = useI18n();
  const docLanguage = getDocumentLanguage(metadata.props);
  const keywords = getDocumentKeywords(metadata.props);
  const scope = SCOPE_FIELDS.map((field) => ({ field, value: getScope(metadata.props, field) })).filter((s) => s.value);
  const reference = getReferenceCatalog(metadata.props);
  const reviewStatus = getReviewStatus(metadata.props);
  const parties = metadata.parties ?? [];
  const partyName = (uuid: string) => {
    const p = parties.find((x) => x.uuid === uuid);
    return p?.name ?? p?.shortName ?? uuid;
  };
  const roleTitle = (id: string) => metadata.roles?.find((r) => r.id === id)?.title ?? id;
  const date = (ts: string | undefined) => (ts ? formatVersionDate(ts, language) : '—');

  return (
    <section data-testid="metadata-view">
      <h2>
        <MarkupView value={metadata.title} label={t('md_title_label')} />
      </h2>
      <dl className="artifact-meta-list">
        <dt>{t('md_version_label')}</dt>
        <dd data-testid="metadata-version">{metadata.version}</dd>
        <dt>{t('mdv_oscal_version')}</dt>
        <dd data-testid="metadata-oscal-version">{metadata.oscalVersion}</dd>
        <dt>{t('mdv_published')}</dt>
        <dd data-testid="metadata-published">{date(metadata.published)}</dd>
        <dt>{t('mdv_last_modified')}</dt>
        <dd data-testid="metadata-last-modified">{date(metadata.lastModified)}</dd>
        {uuid && (
          <>
            <dt>UUID</dt>
            <dd data-testid="metadata-uuid">
              <code>{uuid}</code>
            </dd>
          </>
        )}
        <dt>{t('mdv_document_ids')}</dt>
        <dd data-testid="metadata-document-ids">
          {(metadata.documentIds ?? []).length === 0
            ? '—'
            : (metadata.documentIds ?? []).map((d, i) => (
                <div key={`${d.identifier}|${i}`}>
                  <code>{d.identifier}</code> {d.scheme && <small>({d.scheme})</small>}
                </div>
              ))}
        </dd>
        {origin && (
          <>
            <dt>{t('mdv_origin')}</dt>
            <dd data-testid="metadata-origin">{t(origin === 'user' ? 'mdv_origin_user' : `list_origin_${origin}`)}</dd>
          </>
        )}
        <dt>{t('mdv_language')}</dt>
        <dd data-testid="metadata-language">{docLanguage ?? '—'}</dd>
        <dt>{t('mdv_keywords')}</dt>
        <dd data-testid="metadata-keywords">{keywords.length ? keywords.join(', ') : '—'}</dd>
        {scope.map(({ field, value }) => (
          <Fragment key={field}>
            <dt>{t(`mdv_scope_${field}`)}</dt>
            <dd data-testid={`metadata-scope-${field}`}>{value}</dd>
          </Fragment>
        ))}
        {reference && (
          <>
            <dt>{t('md_reference_catalog_label')}</dt>
            <dd data-testid="metadata-reference-catalog">{backMatter?.resources?.find((r) => `#${r.uuid}` === reference)?.title ?? reference}</dd>
          </>
        )}
        {reviewStatus && (
          <>
            <dt>{t('mdv_review_status')}</dt>
            <dd data-testid="metadata-review-status">
              <ReviewStatus value={reviewStatus} />
            </dd>
          </>
        )}
      </dl>

      {metadata.remarks && (
        <div data-testid="metadata-remarks">
          <h3><Icon name="remarks" /> {t('md_remarks_label')}</h3>
          <MarkupView value={metadata.remarks} multiline label={t('md_remarks_label')} />
        </div>
      )}

      {(metadata.roles ?? []).length > 0 && (
        <>
          <h3>{t('md_roles_heading')}</h3>
          <ul data-testid="metadata-roles">
            {metadata.roles!.map((r) => (
              <li key={r.id}>
                <code>{r.id}</code> — <MarkupView value={r.title} />
              </li>
            ))}
          </ul>
        </>
      )}

      {parties.length > 0 && (
        <>
          <h3>{t('md_parties_heading')}</h3>
          <ul data-testid="metadata-parties">
            {parties.map((p) => (
              <li key={p.uuid}>
                <strong>{p.name ?? p.shortName ?? p.uuid}</strong>{' '}
                <small>
                  (
                  {t(
                    p.type === 'organization'
                      ? 'md_party_type_organization'
                      : 'md_party_type_person',
                  )}
                  )
                </small>
                {(p.emailAddresses ?? []).length > 0 && <> · {p.emailAddresses!.join(', ')}</>}
              </li>
            ))}
          </ul>
        </>
      )}

      {(metadata.responsibleParties ?? []).length > 0 && (
        <>
          <h3>{t('mdv_responsible_parties')}</h3>
          <ul data-testid="metadata-responsible-parties">
            {metadata.responsibleParties!.map((rp) => (
              <li key={rp.roleId}>
                <MarkupView value={roleTitle(rp.roleId)} />:{' '}
                {rp.partyUuids.map(partyName).join(', ')}
              </li>
            ))}
          </ul>
        </>
      )}

      {(metadata.props ?? []).length > 0 && (
        <>
          <h3><Icon name="tag" /> {t('mdv_props')}</h3>
          <PropsTable props={metadata.props!} testId="metadata-props" />
        </>
      )}

      {(metadata.links ?? []).length > 0 && (
        <>
          <h3><Icon name="link" /> {t('mdv_links')}</h3>
          <LinkList links={metadata.links!} testId="metadata-links" />
        </>
      )}

      {(metadata.revisions ?? []).length > 0 && (
        <>
          <h3>{t('mdv_revisions')}</h3>
          <ul data-testid="metadata-revisions">
            {metadata.revisions!.map((r, i) => (
              <li key={i}>
                {r.version && <>v{r.version} · </>}
                {r.title ? <MarkupView value={r.title} /> : '—'}
                {(r.published ?? r.lastModified) && (
                  <small> · {date(r.published ?? r.lastModified)}</small>
                )}
                {r.remarks && <MarkupView value={r.remarks} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
