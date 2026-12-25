// System-characteristics editor: name, description, status, authorization-boundary, and — so every
// required OSCAL field of an SSP can be filled in TALOS (ADR-0040) — system IDs and information
// types (title + description). Deferred: security-impact-level, information-type categorizations
// and impact levels. Decision IDs: ADR-0003, ADR-0017, ADR-0024, ADR-0040.
import { useId } from 'react';
import { useI18n } from '@/shared/i18n';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { DatalistInput } from '@/shared/DatalistInput';
import { SYSTEM_STATUS_STATES } from '@/models/systemStatus';
import { SYSTEM_ID_TYPE_UUID, type SystemCharacteristics } from '@/models/ssp';
import type { Metadata } from '@/models/oscalBase';
import type { OnResponsible } from '@/data/responsiblePlaces';
import { ResponsibleField } from '@/features/shared/responsible/ResponsibleField';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { Field } from '@/shared/form/Field';

const STATUS_OPTIONS = SYSTEM_STATUS_STATES.map((s) => ({ value: s.value, label: s.description }));
const SYSTEM_ID_TYPE_OPTIONS = [
  { value: SYSTEM_ID_TYPE_UUID, label: 'UUID (RFC 4122)' },
  { value: 'http://fedramp.gov/ns/oscal', label: 'FedRAMP' },
];

interface Props {
  value: SystemCharacteristics;
  onChange: (next: SystemCharacteristics) => void;
  /** For who is responsible: it changes the metadata too (ADR-0099). */
  metadata: Metadata;
  onResponsible: OnResponsible;
}

export function SystemCharacteristicsEditor({ value, onChange, metadata, onResponsible }: Props) {
  const { t } = useI18n();
  const typesHint = useId();

  function patch(mutator: (draft: SystemCharacteristics) => void) {
    const draft = structuredClone(value);
    mutator(draft);
    onChange(draft);
  }

  return (
    <div data-testid="system-characteristics-editor">
      <Field label={t('sc_system_name_label')}>
        <input
          data-testid="sc-system-name"
          value={value.systemName}
          onChange={(e) => patch((d) => (d.systemName = e.target.value))}
        />
      </Field>
      <Field label={t('common_description')} composite wide>
        <MarkupEditor
          dataTestId="sc-description"
          ariaLabel={t('common_description')}
          rows={5}
          value={value.description}
          onChange={(v) => patch((d) => (d.description = v))}
        />
      </Field>
      <Field label={t('sc_status_label')}>
        <DatalistInput
          dataTestId="sc-status"
          listId="system-status-options"
          options={STATUS_OPTIONS}
          value={value.status.state}
          onChange={(v) => patch((d) => (d.status.state = v))}
        />
      </Field>
      <Field label={t('resp_heading')} composite wide hint={t('resp_system_hint')}>
        <ResponsibleField testId="sc-responsible" form="parties" place="system" metadata={metadata} value={value.responsibleParties} onChange={(change) => onResponsible({ kind: 'system' }, change)} />
      </Field>
      <fieldset data-testid="sc-system-ids">
        <legend>{t('sc_system_ids_heading')}</legend>
        {(value.systemIds ?? []).map((sid, i) => (
          <div key={i} className="fields fields--bar" data-testid="sc-system-id-row">
            <Field label={t('sc_system_id_type_label')} oscal="field_system_id_type">
              <DatalistInput
                dataTestId="sc-system-id-type"
                listId={`system-id-type-options-${i}`}
                options={SYSTEM_ID_TYPE_OPTIONS}
                value={sid.identifierType ?? ''}
                onChange={(v) =>
                  patch((d) => {
                    if (v) d.systemIds[i]!.identifierType = v;
                    else delete d.systemIds[i]!.identifierType;
                  })
                }
              />
            </Field>
            <Field label={t('sc_system_id_value_label')}>
              <input
                data-testid="sc-system-id-value"
                value={sid.id}
                onChange={(e) => patch((d) => (d.systemIds[i]!.id = e.target.value))}
              />
            </Field>
            <IconButton icon="delete" label={t('sc_remove_system_id_aria', { id: sid.id })} data-testid="sc-remove-system-id"
              onClick={() => patch((d) => d.systemIds.splice(i, 1))} />
          </div>
        ))}
        <button
          type="button"
          data-testid="sc-add-system-id"
          onClick={() => patch((d) => (d.systemIds ??= []).push({ identifierType: SYSTEM_ID_TYPE_UUID, id: globalThis.crypto.randomUUID() }))}
        >
          <Icon name="add" /> {t('sc_add_system_id')}
        </button>
      </fieldset>
      <fieldset aria-describedby={typesHint} data-testid="sc-information-types">
        <legend>{t('sc_information_types_heading')}</legend>
        <p>
          <small id={typesHint}>{t('sc_information_types_hint')}</small>
        </p>
        {(value.systemInformation?.informationTypes ?? []).map((it, i) => (
          <div key={it.uuid ?? i} className="form-item" data-testid="sc-information-type-row">
            <Field label={t('sc_information_type_title_label')}>
              <input
                data-testid="sc-information-type-title"
                value={it.title}
                onChange={(e) => patch((d) => (d.systemInformation.informationTypes[i]!.title = e.target.value))}
              />
            </Field>
            <Field label={t('common_description')} composite wide>
              <MarkupEditor
                dataTestId="sc-information-type-description"
                ariaLabel={t('common_description')}
                rows={3}
                value={it.description}
                onChange={(v) => patch((d) => (d.systemInformation.informationTypes[i]!.description = v))}
              />
            </Field>
            <IconButton icon="delete" label={t('sc_remove_information_type_aria', { title: it.title })} data-testid="sc-remove-information-type"
              onClick={() => patch((d) => d.systemInformation.informationTypes.splice(i, 1))} />
          </div>
        ))}
        <button
          type="button"
          data-testid="sc-add-information-type"
          onClick={() =>
            patch((d) => {
              d.systemInformation ??= { informationTypes: [] };
              (d.systemInformation.informationTypes ??= []).push({
                uuid: globalThis.crypto.randomUUID(),
                title: '',
                description: '',
              });
            })
          }
        >
          <Icon name="add" /> {t('sc_add_information_type')}
        </button>
      </fieldset>
      <Field label={t('sc_authorization_boundary_label')} oscal="field_authorization_boundary" composite wide>
        <MarkupEditor
          dataTestId="sc-authorization-boundary"
          ariaLabel={t('sc_authorization_boundary_label')}
          rows={5}
          value={value.authorizationBoundary.description}
          onChange={(v) => patch((d) => (d.authorizationBoundary.description = v))}
        />
      </Field>
    </div>
  );
}
