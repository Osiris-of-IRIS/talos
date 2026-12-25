// Reusable metadata editor — used by every artifact type. Decision IDs: ADR-0003, ADR-0015, ADR-0017, ADR-0019, ADR-0012, ADR-0045, ADR-0069, ADR-0072, ADR-0086, ADR-0099.
import { useId, useState, type ReactNode } from 'react';
import { externalizeLink, isExternalUrl } from '@/models/backMatter';
import { creatorProblems as getCreatorProblems } from '@/models/creator';
import { formatCreatorProblem } from '@/shared/complianceMessages';
import { useI18n } from '@/shared/i18n';
import { MarkupEditor } from '@/shared/MarkupEditor';
import {
  getDocumentKeywords,
  getDocumentLanguage,
  withDocumentKeywords,
  withDocumentLanguage,
} from '@/models/documentProps';
import { withScope, type ScopeField } from '@/models/scopeProps';
import { ResponsibleField } from './responsible/ResponsibleField';
import { withoutParty, withoutRole } from '@/models/responsible';
import { ScopeFields } from './ScopeFields';
import { VersionField } from './VersionField';
import type { OscalArtifact, Party, ResponsibleParty } from '@/models/oscalBase';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';
import { OptionalMark } from '@/shared/form/OptionalMark';

interface Props<T extends OscalArtifact> {
  artifact: T;
  onChange: (next: T) => void;
  /** Offer these scope fields of BSI: profiles and component-definitions (ADR-0069, ADR-0088). */
  scopeFields?: readonly ScopeField[];
  /** More fields in the group of the scope. */
  scopeExtra?: ReactNode;
  /** In a form that requires title, remarks and creator: mark everything else as optional (ADR-0086). */
  markOptional?: boolean;
}

export function MetadataEditor<T extends OscalArtifact>({ artifact, onChange, scopeFields = [], scopeExtra, markOptional = false }: Props<T>) {
  const { t } = useI18n();
  const ids = useId();
  const [linkHref, setLinkHref] = useState('');
  const [linkText, setLinkText] = useState('');
  const [roleId, setRoleId] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [roleError, setRoleError] = useState<string | null>(null);
  const [partyType, setPartyType] = useState<Party['type']>('organization');
  const [partyName, setPartyName] = useState('');
  const [partyEmail, setPartyEmail] = useState('');
  // Keywords are edited as comma-separated text and committed on blur, so a trailing comma survives typing.
  const [keywordsDraft, setKeywordsDraft] = useState<string | null>(null);

  function patch(mutator: (draft: T) => void) {
    const draft = structuredClone(artifact);
    mutator(draft);
    onChange(draft);
  }

  const md = artifact.metadata;
  const links = md.links ?? [];
  const roles = md.roles ?? [];
  const parties = md.parties ?? [];
  const responsibleParties = md.responsibleParties ?? [];

  function addRole() {
    const id = roleId.trim();
    const title = roleTitle.trim();
    if (!id || !title) return;
    if (roles.some((r) => r.id === id)) {
      setRoleError(t('md_role_duplicate_error', { id }));
      return;
    }
    patch((d) => ((d.metadata.roles ??= []).push({ id, title })));
    setRoleId('');
    setRoleTitle('');
    setRoleError(null);
  }

  // Whatever named it does not any more, in the whole document (ADR-0099 §1).
  const removeRole = (id: string) => onChange(withoutRole(artifact, id));

  function addParty() {
    const name = partyName.trim();
    if (!name) return;
    const email = partyEmail.trim();
    patch((d) =>
      (d.metadata.parties ??= []).push({
        uuid: crypto.randomUUID(),
        type: partyType,
        name,
        ...(email ? { emailAddresses: [email] } : {}),
      }),
    );
    setPartyName('');
    setPartyEmail('');
  }

  function patchParty(uuid: string, mutator: (p: Party) => void) {
    patch((d) => {
      const p = (d.metadata.parties ?? []).find((x) => x.uuid === uuid);
      if (p) mutator(p);
    });
  }

  function setPartyEmailValue(uuid: string, value: string) {
    const v = value.trim();
    patchParty(uuid, (p) => {
      if (v) p.emailAddresses = [v];
      else delete p.emailAddresses;
    });
  }

  function setAddressField(uuid: string, field: 'city' | 'state' | 'postalCode' | 'country' | 'line', value: string) {
    patchParty(uuid, (p) => {
      const addr = (p.addresses ??= [{}])[0]!;
      if (field === 'line') {
        if (value.trim()) addr.addrLines = [value];
        else delete addr.addrLines;
      } else if (value.trim()) {
        addr[field] = value;
      } else {
        delete addr[field];
      }
      // drop an empty address object entirely
      if (Object.keys(addr).length === 0) delete p.addresses;
    });
  }

  function toggleMembership(uuid: string, orgUuid: string) {
    patchParty(uuid, (p) => {
      const set = new Set(p.memberOfOrganizations ?? []);
      if (set.has(orgUuid)) set.delete(orgUuid);
      else set.add(orgUuid);
      if (set.size > 0) p.memberOfOrganizations = [...set];
      else delete p.memberOfOrganizations;
    });
  }

  const removeParty = (uuid: string) => onChange(withoutParty(artifact, uuid));

  const organizations = parties.filter((p) => p.type === 'organization');
  // ADR-0019: mandatory creator (name + email), localized (ADR-0012, ADR-0040).
  const creatorProblems = getCreatorProblems(md).map((p) => formatCreatorProblem(t, p));

  function addLink() {
    const href = linkHref.trim();
    if (!href) return;
    patch((d) => {
      // External URLs are externalized into back-matter and referenced by #uuid (ADR-0015).
      const link = externalizeLink(d, { href, ...(linkText.trim() ? { text: linkText.trim() } : {}) });
      (d.metadata.links ??= []).push(link);
    });
    setLinkHref('');
    setLinkText('');
  }

  return (
    <fieldset data-testid="metadata-editor">
      <legend>{t('md_legend')}</legend>

      <div className="fields">
      <Field label={t('md_title_label')} wide>
        <input
          data-testid="md-title"
          value={md.title}
          onChange={(e) => patch((d) => (d.metadata.title = e.target.value))}
        />
      </Field>

      <VersionField optional={markOptional} version={md.version} onChange={(version) => patch((d) => (d.metadata.version = version))} />

      <div className="fields field--wide">
      <Field label={t('md_language_label')} optional={markOptional} oscal="field_language" hint={t('md_language_hint')}>
        <input
          data-testid="md-language"
          value={getDocumentLanguage(md.props) ?? ''}
          onChange={(e) => patch((d) => (d.metadata.props = withDocumentLanguage(d.metadata.props, e.target.value)))}
        />
      </Field>

      <Field label={t('md_keywords_label')} optional={markOptional} oscal="field_keywords" hint={t('md_keywords_hint')}>
        <input
          data-testid="md-keywords"
          value={keywordsDraft ?? getDocumentKeywords(md.props).join(', ')}
          onFocus={() => setKeywordsDraft(getDocumentKeywords(md.props).join(', '))}
          onChange={(e) => setKeywordsDraft(e.target.value)}
          onBlur={() => {
            if (keywordsDraft !== null) {
              const text = keywordsDraft;
              patch((d) => (d.metadata.props = withDocumentKeywords(d.metadata.props, [text])));
            }
            setKeywordsDraft(null);
          }}
        />
      </Field>
      </div>

      {scopeFields.length > 0 && (
        <ScopeFields
          fields={scopeFields}
          optional={markOptional}
          props={md.props}
          onChange={(field, value) => patch((d) => (d.metadata.props = withScope(d.metadata.props, field, value)))}
        >
          {scopeExtra}
        </ScopeFields>
      )}
      </div>

      <Field label={t('md_remarks_label')} composite wide>
        <MarkupEditor
          dataTestId="md-remarks"
          ariaLabel={t('md_remarks_label')}
          rows={7}
          value={md.remarks ?? ''}
          onChange={(v) => patch((d) => (d.metadata.remarks = v || undefined))}
        />
      </Field>

      <div role="group" aria-labelledby={`${ids}-roles`} aria-describedby={`${ids}-roles-hint`} data-testid="md-roles">
        <strong id={`${ids}-roles`}>{t('md_roles_heading')}</strong> {markOptional && <OptionalMark />} <small id={`${ids}-roles-hint`}>{t('md_roles_hint')}</small>
        <ul className="icon-list">
          {roles.map((r) => (
            <li key={r.id} data-testid="md-role">
              <Icon name="role" /> <strong>{r.title}</strong> <small>({r.id})</small>{' '}
              <IconButton icon="close" label={t('md_remove_role', { id: r.id })} onClick={() => removeRole(r.id)} />
            </li>
          ))}
        </ul>
        <div className="fields fields--bar">
        <Field label={t('md_role_id_label')}>
        <input
          data-testid="md-role-id"
          placeholder={t('md_role_id_placeholder')}
          value={roleId}
          onChange={(e) => setRoleId(e.target.value)}
        />
        </Field>
        <Field label={t('md_role_title_placeholder')}>
        <input
          data-testid="md-role-title"
          value={roleTitle}
          onChange={(e) => setRoleTitle(e.target.value)}
        />
        </Field>
        <button type="button" data-testid="md-add-role" onClick={addRole}>
          <Icon name="add" /> {t('md_add_role')}
        </button>
        </div>
        {roleError && (
          <p role="alert" data-testid="md-role-error">
            <Icon name="warning" /> {roleError}
          </p>
        )}
      </div>

      <div role="group" aria-labelledby={`${ids}-parties`} aria-describedby={`${ids}-parties-hint`} data-testid="md-parties">
        <strong id={`${ids}-parties`}>{t('md_parties_heading')}</strong> <small id={`${ids}-parties-hint`}>{t('md_parties_hint')}</small>
        <ul className="icon-list">
          {parties.map((p) => (
            <li key={p.uuid} data-testid="md-party">
              <Icon name={p.type === 'person' ? 'person' : 'organization'} /> <strong>{p.name}</strong>{' '}
              {p.emailAddresses?.[0] && (
                <small>
                  <Icon name="email" /> {p.emailAddresses[0]}
                </small>
              )}{' '}
              <IconButton icon="close" label={t('md_remove_party', { name: p.name ?? '' })} onClick={() => removeParty(p.uuid)} />
              <details data-testid={`md-party-details-${p.uuid}`}>
                <summary>{t('md_party_details_summary')}</summary>
                <Field label={t('md_email_label')}>
                  <input
                    aria-label={t('md_email_for', { name: p.name ?? '' })}
                    value={p.emailAddresses?.[0] ?? ''}
                    onChange={(e) => setPartyEmailValue(p.uuid, e.target.value)}
                  />
                </Field>
                <fieldset>
                  <legend>{t('md_address_legend')}</legend>
                  <div className="fields">
                  <Field label={t('md_address_line_placeholder')}>
                  <input
                    aria-label={t('md_address_line_for', { name: p.name ?? '' })}
                    value={p.addresses?.[0]?.addrLines?.[0] ?? ''}
                    onChange={(e) => setAddressField(p.uuid, 'line', e.target.value)}
                  />
                  </Field>
                  <Field label={t('md_city_placeholder')}>
                  <input
                    aria-label={t('md_city_for', { name: p.name ?? '' })}
                    value={p.addresses?.[0]?.city ?? ''}
                    onChange={(e) => setAddressField(p.uuid, 'city', e.target.value)}
                  />
                  </Field>
                  <Field label={t('md_postal_code_placeholder')}>
                  <input
                    aria-label={t('md_postal_code_for', { name: p.name ?? '' })}
                    value={p.addresses?.[0]?.postalCode ?? ''}
                    onChange={(e) => setAddressField(p.uuid, 'postalCode', e.target.value)}
                  />
                  </Field>
                  <Field label={t('md_country_placeholder')}>
                  <input
                    aria-label={t('md_country_for', { name: p.name ?? '' })}
                    value={p.addresses?.[0]?.country ?? ''}
                    onChange={(e) => setAddressField(p.uuid, 'country', e.target.value)}
                  />
                  </Field>
                  </div>
                </fieldset>
                {organizations.some((o) => o.uuid !== p.uuid) && (
                  <fieldset>
                    <legend>{t('md_member_of_orgs_legend')}</legend>
                    {organizations
                      .filter((o) => o.uuid !== p.uuid)
                      .map((o) => (
                        <label key={o.uuid}>
                          <input
                            type="checkbox"
                            checked={(p.memberOfOrganizations ?? []).includes(o.uuid)}
                            onChange={() => toggleMembership(p.uuid, o.uuid)}
                          />
                          {o.name}
                        </label>
                      ))}
                  </fieldset>
                )}
              </details>
            </li>
          ))}
        </ul>
        <div className="fields fields--bar">
        <Field label={t('md_party_type')}>
        <select
          data-testid="md-party-type"
          value={partyType}
          onChange={(e) => setPartyType(e.target.value as Party['type'])}
        >
          <option value="organization">{t('md_party_type_organization')}</option>
          <option value="person">{t('md_party_type_person')}</option>
        </select>
        </Field>
        <Field label={t('md_party_name_placeholder')}>
        <input
          data-testid="md-party-name"
          value={partyName}
          onChange={(e) => setPartyName(e.target.value)}
        />
        </Field>
        <Field label={t('md_party_email_label')} hint={t('md_party_email_hint')}>
        <input
          data-testid="md-party-email"
          value={partyEmail}
          onChange={(e) => setPartyEmail(e.target.value)}
        />
        </Field>
        <button type="button" data-testid="md-add-party" onClick={addParty}>
          <Icon name="add" /> {t('md_add_party')}
        </button>
        </div>
      </div>

      <div role="group" aria-labelledby={`${ids}-responsible-parties`} aria-describedby={`${ids}-responsible-parties-hint`} data-testid="md-responsible-parties">
        <strong id={`${ids}-responsible-parties`}>{t('md_responsible_parties_heading')}</strong> <small id={`${ids}-responsible-parties-hint`}>{t('md_responsible_parties_hint')}</small>
        {creatorProblems.length > 0 ? (
          <p role="status" data-testid="md-creator-status" style={{ color: 'var(--color-warning, #a15c00)' }}>
            <Icon name="warning" /> {t('md_creator_required', { problems: creatorProblems.join(' ') })}
          </p>
        ) : (
          <p data-testid="md-creator-status" style={{ color: 'var(--color-ok, #1a7f37)' }}>
            ✓ {t('md_creator_set')}
          </p>
        )}
        <ResponsibleField
          testId="md-rp"
          form="parties"
          metadata={md}
          value={responsibleParties}
          onChange={(change) =>
            patch((d) => {
              const { metadata, list } = change({ metadata: d.metadata, list: d.metadata.responsibleParties });
              d.metadata = { ...metadata, responsibleParties: list as ResponsibleParty[] };
            })
          }
        />
      </div>

      <div role="group" aria-labelledby={`${ids}-links`} aria-describedby={`${ids}-links-hint`} data-testid="md-links">
        <strong id={`${ids}-links`}>{t('md_links_heading')}</strong> {markOptional && <OptionalMark />} <small id={`${ids}-links-hint`}>{t('md_links_hint')}</small>
        <ul className="icon-list">
          {links.map((l, i) => (
            <li key={`${l.href}-${i}`} data-testid="md-link">
              <Icon name="link" /> {l.text ?? l.href} <small>({l.href})</small>{' '}
              <IconButton icon="close" label={t('md_remove_link', { text: l.text ?? l.href })} onClick={() => patch((d) => d.metadata.links?.splice(i, 1))} />
            </li>
          ))}
        </ul>
        <div className="fields fields--bar">
        <Field label={t('md_link_href_label')} oscal="field_link_href">
        <input
          data-testid="md-link-href"
          aria-describedby={isExternalUrl(linkHref) ? `${ids}-link-external` : undefined}
          placeholder={t('md_link_href_placeholder')}
          value={linkHref}
          onChange={(e) => setLinkHref(e.target.value)}
        />
        </Field>
        <Field label={t('md_link_text_placeholder')}>
        <input
          data-testid="md-link-text"
          value={linkText}
          onChange={(e) => setLinkText(e.target.value)}
        />
        </Field>
        <button type="button" data-testid="md-add-link" onClick={addLink}>
          <Icon name="add" /> {t('md_add_link')}
        </button>
        </div>
        {isExternalUrl(linkHref) && <small id={`${ids}-link-external`}> {t('md_link_backmatter_hint')}</small>}
      </div>
    </fieldset>
  );
}
