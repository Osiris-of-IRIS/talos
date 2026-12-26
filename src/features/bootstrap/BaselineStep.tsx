// First step of the bootstrap assistant: the style, and the catalog, profile or asset it needs (ADR-0111 §2). Decision IDs: ADR-0111, ADR-0026, ADR-0053, ADR-0040.
import { useId } from 'react';
import { Link } from 'react-router-dom';
import type { StoredArtifact } from '@/data/db';
import type { Asset } from '@/models/asset';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import { Field } from '@/shared/form/Field';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import type { BaselineChoice, Methodology } from './baselineChoice';

/** Value of the option, and the texts of its label and hint. */
const METHODOLOGIES: readonly [Methodology, string][] = [
  ['nist', 'nist'],
  ['bsi', 'bsi'],
  ['single-system', 'single'],
];

interface Props {
  choice: BaselineChoice;
  onChange: (change: Partial<BaselineChoice>) => void;
  assets: readonly Asset[];
  catalogs: readonly StoredArtifact<Catalog>[];
  profiles: readonly StoredArtifact<Profile>[];
  /** Says that a document cannot be used (ADR-0040). */
  markerFor: (uuid: string) => string;
}

export function BaselineStep({ choice, onChange, assets, catalogs, profiles, markerFor }: Props) {
  const { t } = useI18n();
  const hints = useId();
  const { methodology } = choice;
  const options = (records: readonly StoredArtifact<Catalog | Profile>[]) =>
    records.map((r) => (
      <option key={r.uuid} value={r.uuid}>
        {r.artifact.metadata.title}
        {markerFor(r.uuid) && ` — ${markerFor(r.uuid)}`}
      </option>
    ));
  return (
    <>
      <fieldset>
        <legend>{t('bootstrap_step_methodology_heading')}</legend>
        {METHODOLOGIES.map(([value, text]) => (
          <div key={value}>
            <label>
              <input
                type="radio"
                name="methodology"
                value={value}
                checked={methodology === value}
                onChange={() => onChange({ methodology: value })}
                data-testid={`bootstrap-methodology-${value}`}
                aria-describedby={`${hints}-${value}`}
              />{' '}
              {t(`bootstrap_methodology_${text}_label`)}
            </label>
            <p>
              <small id={`${hints}-${value}`}>{t(`bootstrap_methodology_${text}_hint`)}</small>
            </p>
          </div>
        ))}
      </fieldset>

      {methodology === 'single-system' && (
        <fieldset>
          <legend>{t('bootstrap_step_single_heading')}</legend>
          <Field label={t('bootstrap_single_asset_label')}>
            <select data-testid="bootstrap-single-asset-select" value={choice.singleAssetId} onChange={(e) => onChange({ singleAssetId: e.target.value })}>
              <option value="">{t('bootstrap_single_asset_placeholder')}</option>
              {assets.map((a) => (
                <option key={a.assetId} value={a.assetId}>
                  {a.name} ({a.assetId})
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('bootstrap_single_source_label')}>
            <select data-testid="bootstrap-single-source-select" value={choice.singleSourceUuid} onChange={(e) => onChange({ singleSourceUuid: e.target.value })}>
              <option value="">{t('bootstrap_single_source_placeholder')}</option>
              <optgroup label={t('bootstrap_single_source_group_catalogs')}>{options(catalogs)}</optgroup>
              <optgroup label={t('bootstrap_single_source_group_profiles')}>{options(profiles)}</optgroup>
            </select>
          </Field>
        </fieldset>
      )}

      {methodology === 'nist' && (
        <fieldset>
          <legend>{t('bootstrap_step_profile_heading')}</legend>
          {profiles.length === 0 ? (
            <p data-testid="bootstrap-no-profiles" role="alert">
              <Icon name="warning" /> {t('bootstrap_no_profiles_hint_pre')}{' '}
              <Link to="/profiles">{t('landing_feature_profiles')}</Link>
              {t('bootstrap_no_profiles_hint_mid')}
            </p>
          ) : (
            <Field label={t('bootstrap_profile_label')}>
              <select data-testid="bootstrap-profile-select" value={choice.profileUuid} onChange={(e) => onChange({ profileUuid: e.target.value })}>
                <option value="">{t('bootstrap_profile_placeholder')}</option>
                {options(profiles)}
              </select>
            </Field>
          )}
        </fieldset>
      )}

      {methodology === 'bsi' && (
        <fieldset>
          <legend>{t('bootstrap_step_catalog_heading')}</legend>
          <Field label={t('bootstrap_catalog_label')}>
            <select data-testid="bootstrap-catalog-select" value={choice.catalogUuid} onChange={(e) => onChange({ catalogUuid: e.target.value })}>
              <option value="">{t('bootstrap_catalog_placeholder')}</option>
              {options(catalogs)}
            </select>
          </Field>
          <p>
            <small>{t('bootstrap_profile_note')}</small>
          </p>
        </fieldset>
      )}
    </>
  );
}
