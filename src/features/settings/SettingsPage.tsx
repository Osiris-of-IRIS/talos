// User settings page (ADR-0041): every per-user preference in one place — language, theme, the
// default creator identity (ADR-0033 → ADR-0019's creator role in every new artifact), the SSP
// `this-system` default component, and download/upload of all settings as one JSON file.
// Language, theme and the SSP toggle apply at once (no reload); the creator fields are saved
// explicitly because they are free text. The tab "Views" holds what decides how much is shown (ADR-0081), "Automation" the programs that
// work with TALOS (ADR-0092).
// Decision IDs: ADR-0092, ADR-0041, ADR-0033, ADR-0012, ADR-0020, ADR-0081.
import { errorDetail } from '@/shared/messages';
import { lazy, Suspense, useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  exportUserSettingsFile,
  importUserSettingsFile,
  updateUserSettings,
} from '@/data/userSettingsStore';
import { downloadTextFile, readFileAsText } from '@/data/fileIo';
import {
  HOMEPAGE_VIEWS,
  SETTINGS_LANGUAGES,
  SETTINGS_THEMES,
  hasDefaultCreator,
  type SettingsLanguage,
  type SettingsProblem,
  type SettingsTheme,
} from '@/models/userSettings';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { Tabs } from '@/shared/Tabs';
import { useToast } from '@/shared/toast';
import { useUserSettingsState } from '@/shared/useUserSettings';
import { formatSettingsProblem } from '@/shared/settingsMessages';
import { VersionStrategySelect } from '@/features/shared/VersionStrategySelect';
import { NotificationSettings } from '@/features/notifications/NotificationSettings';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';
import { AssessmentMonthsField } from './AssessmentMonthsField';

/** Loaded when the tab is opened: it brings everything that reads and writes documents. */
const AutomationSettings = lazy(() => import('@/features/automation/AutomationSettings').then((m) => ({ default: m.AutomationSettings })));

const LANGUAGE_LABEL: Record<SettingsLanguage, string> = { en: 'English', de: 'Deutsch' };

export function SettingsPage() {
  const { t } = useI18n();
  const hints = useId();
  const { showToast } = useToast();
  const { settings, loaded } = useUserSettingsState();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [uuid, setUuid] = useState('');
  const [saving, setSaving] = useState(false);
  useUnsavedChanges([name, email, uuid], [settings.creator.name, settings.creator.email, settings.creator.uuid]);
  const [creatorErrors, setCreatorErrors] = useState<SettingsProblem[]>([]);
  const [uploadErrors, setUploadErrors] = useState<SettingsProblem[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  // The form mirrors the stored creator: on load, and whenever it changes elsewhere (save, clear,
  // a settings-file upload). Unsaved typing is not overwritten — the stored creator is unchanged then.
  useEffect(() => {
    setName(settings.creator.name);
    setEmail(settings.creator.email);
    setUuid(settings.creator.uuid);
  }, [settings.creator]);

  const configured = hasDefaultCreator({ name, email, uuid });
  const isEmpty = !name.trim() && !email.trim() && !uuid.trim();

  async function saveCreator(
    creator: { name: string; email: string; uuid: string },
    toastKey: string,
  ) {
    setSaving(true);
    try {
      const result = await updateUserSettings((s) => ({ ...s, creator }));
      if (!result.ok) {
        setCreatorErrors(result.errors);
        return;
      }
      setCreatorErrors([]);
      showToast(
        t(result.persisted ? toastKey : 'settings_not_persisted_toast'),
        result.persisted ? 'success' : 'warning',
      );
    } finally {
      setSaving(false);
    }
  }

  function onSave() {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim();
    // Stable identity (ADR-0033): once a uuid is picked here (user-supplied or auto-generated on
    // this first save), it is persisted and reused for every subsequent document — never re-minted
    // on a later save — so the same person keeps the same OSCAL party uuid across every artifact.
    let effectiveUuid = uuid.trim();
    if (!effectiveUuid && trimmedName && trimmedEmail)
      effectiveUuid = globalThis.crypto.randomUUID();
    void saveCreator(
      { name: trimmedName, email: trimmedEmail, uuid: effectiveUuid },
      'settings_saved_toast',
    );
  }

  function onClear() {
    void saveCreator({ name: '', email: '', uuid: '' }, 'settings_cleared_toast');
  }

  async function change(patch: Parameters<typeof updateUserSettings>[0]) {
    const result = await updateUserSettings(patch);
    if (result.ok && !result.persisted) showToast(t('settings_not_persisted_toast'), 'warning');
  }

  function onDownload() {
    try {
      const { text, filename } = exportUserSettingsFile();
      downloadTextFile(text, filename);
    } catch (e) {
      showToast(
        t('settings_download_failed', { error: errorDetail(t, e) }),
        'error',
      );
    }
  }

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const result = await importUserSettingsFile(await readFileAsText(file));
      if (!result.ok) {
        setUploadErrors(result.errors);
        showToast(
          t('settings_upload_rejected', { file: file.name, count: result.errors.length }),
          'error',
        );
        return;
      }
      setUploadErrors([]);
      setCreatorErrors([]);
      showToast(t('settings_upload_success', { file: file.name }), 'success');
      if (result.warnings.length > 0) {
        showToast(
          t('settings_upload_unknown_keys', {
            keys: result.warnings.map((w) => w.path).join(', '),
          }),
          'warning',
        );
      }
    } catch (err) {
      // Reading the file itself failed (e.g. permission revoked) — never crash the page.
      setUploadErrors([]);
      showToast(
        t('settings_upload_read_failed', {
          error: errorDetail(t, err),
        }),
        'error',
      );
    }
  }

  if (!loaded) return <main>{t('common_loading')}</main>;

  const general = (
    <>
      <fieldset>
        <legend>{t('settings_appearance_legend')}</legend>
        <div className="fields">
        <Field label={t('settings_language_label')}>
          <select
            data-testid="settings-language"
            value={settings.language}
            onChange={(e) => void change({ language: e.target.value as SettingsLanguage })}
          >
            {SETTINGS_LANGUAGES.map((lang) => (
              <option key={lang} value={lang}>
                {LANGUAGE_LABEL[lang]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('settings_theme_label')}>
          <select
            data-testid="settings-theme"
            value={settings.theme}
            onChange={(e) => void change({ theme: e.target.value as SettingsTheme })}
          >
            {SETTINGS_THEMES.map((theme) => (
              <option key={theme} value={theme}>
                {t(`settings_theme_${theme}`)}
              </option>
            ))}
          </select>
        </Field>
        </div>
        <p>
          <small>{t('settings_applies_immediately')}</small>
        </p>
      </fieldset>

      <fieldset aria-describedby={`${hints}-creator`}>
        <legend>{t('settings_creator_legend')}</legend>
        <p>
          <small id={`${hints}-creator`}>{t('settings_creator_hint')}</small>
        </p>
        <div className="fields">
        <Field label={t('settings_creator_name_label')}>
          <input
            data-testid="settings-creator-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label={t('settings_creator_email_label')}>
          <input
            data-testid="settings-creator-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field label={t('settings_creator_uuid_label')} hint={t('settings_creator_uuid_hint')} wide>
          <input
            data-testid="settings-creator-uuid"
            placeholder={t('settings_creator_uuid_placeholder')}
            value={uuid}
            onChange={(e) => setUuid(e.target.value)}
          />
        </Field>
        </div>
        {creatorErrors.length > 0 && (
          <ul role="alert" data-testid="settings-creator-errors">
            {creatorErrors.map((p) => (
              <li key={`${p.code} ${p.path}`}>{formatSettingsProblem(t, p)}</li>
            ))}
          </ul>
        )}
        {configured ? (
          <p data-testid="settings-creator-status" style={{ color: 'var(--color-ok, #1a7f37)' }}>
            ✓ {t('settings_creator_status_configured')}
          </p>
        ) : (
          <p data-testid="settings-creator-status">
            <small>{t('settings_creator_status_unconfigured')}</small>
          </p>
        )}
        <button type="button" data-testid="settings-save" disabled={saving} onClick={onSave}>
          <Icon name="save" /> {t('common_save')}
        </button>{' '}
        <button
          type="button"
          data-testid="settings-clear"
          disabled={saving || isEmpty}
          onClick={onClear}
        >
          <Icon name="delete" /> {t('settings_clear_button')}
        </button>
      </fieldset>

      <fieldset>
        <legend>{t('settings_documents_legend')}</legend>
        <Field label={t('settings_versioning_label')} hint={t('settings_versioning_hint')}>
          <VersionStrategySelect
            testId="settings-versioning"
            value={settings.documents.versioning}
            disabled={saving}
            onChange={(versioning) => void change((s) => ({ ...s, documents: { ...s.documents, versioning } }))}
          />
        </Field>
      </fieldset>

      <fieldset>
        <legend>{t('settings_ssp_legend')}</legend>
        <label>
          <input
            type="checkbox"
            data-testid="settings-ssp-this-system"
            aria-describedby={`${hints}-this-system`}
            checked={settings.ssp.seedThisSystemComponent}
            onChange={(e) => {
              // Read now: React restores a controlled checkbox right after this handler returns.
              const seedThisSystemComponent = e.target.checked;
              void change((s) => ({ ...s, ssp: { ...s.ssp, seedThisSystemComponent } }));
            }}
          />{' '}
          {t('settings_ssp_this_system_label')}
        </label>
        <p>
          <small id={`${hints}-this-system`}>{t('settings_ssp_this_system_hint')}</small>
        </p>
      </fieldset>

      <fieldset>
        <legend>{t('settings_assessment_legend')}</legend>
        <AssessmentMonthsField
          aria-describedby={`${hints}-months`}
          value={settings.assessment.currentForMonths}
          disabled={saving}
          onChange={(currentForMonths) =>
            void change((s) => ({ ...s, assessment: { ...s.assessment, currentForMonths } }))
          }
        />
        <p>
          <small id={`${hints}-months`}>{t('settings_assessment_months_hint')}</small>
        </p>
      </fieldset>

      <NotificationSettings value={settings.notifications} onChange={(notifications) => void change((s) => ({ ...s, notifications }))} />

      <fieldset aria-describedby={`${hints}-file`}>
        <legend>{t('settings_file_legend')}</legend>
        <p>
          <small id={`${hints}-file`}>{t('settings_file_hint')}</small>
        </p>
        <button type="button" data-testid="settings-download" onClick={onDownload}>
          <Icon name="download" /> {t('settings_download_button')}
        </button>{' '}
        <button
          type="button"
          data-testid="settings-upload"
          onClick={() => fileInput.current?.click()}
        >
          <Icon name="upload" /> {t('settings_upload_button')}
        </button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          hidden
          data-testid="settings-upload-input"
          onChange={(e) => void onUpload(e)}
        />
        {uploadErrors.length > 0 && (
          <div role="alert" data-testid="settings-upload-errors">
            <p>
              <strong>{t('settings_upload_errors_heading')}</strong>
            </p>
            <ul>
              {uploadErrors.map((p) => (
                <li key={`${p.code} ${p.path}`} data-testid="settings-upload-error">
                  {formatSettingsProblem(t, p)}
                </li>
              ))}
            </ul>
          </div>
        )}
      </fieldset>
    </>
  );
  const views = (
    <>
      <fieldset>
        <legend>{t('settings_homepage_legend')}</legend>
        {HOMEPAGE_VIEWS.map((homepage) => (
          <p key={homepage}>
            <label>
              <input
                type="radio"
                name="settings-homepage"
                data-testid={`settings-homepage-${homepage}`}
                checked={settings.views.homepage === homepage}
                onChange={() => void change((s) => ({ ...s, views: { ...s.views, homepage } }))}
              />{' '}
              {t(`settings_homepage_${homepage}`)} <small>{t(`settings_homepage_${homepage}_hint`)}</small>
            </label>
          </p>
        ))}
      </fieldset>

      <fieldset>
        <legend>{t('panel_title')}</legend>
        <label>
          <input
            type="checkbox"
            data-testid="settings-side-panel"
            aria-describedby={`${hints}-panel`}
            checked={settings.views.sidePanel}
            onChange={(e) => {
              const sidePanel = e.target.checked;
              void change((s) => ({ ...s, views: { ...s.views, sidePanel } }));
            }}
          />{' '}
          {t('settings_panel_label')}
        </label>
        <p>
          <small id={`${hints}-panel`}>{t('settings_panel_hint')}</small>
        </p>
      </fieldset>

      <fieldset>
        <legend>{t('settings_expert_legend')}</legend>
        <label>
          <input
            type="checkbox"
            data-testid="settings-oscal-expert"
            aria-describedby={`${hints}-expert`}
            checked={settings.expert.showOscalDetails}
            onChange={(e) => {
              const showOscalDetails = e.target.checked;
              void change((s) => ({ ...s, expert: { ...s.expert, showOscalDetails } }));
            }}
          />{' '}
          {t('settings_expert_label')}
        </label>
        <p>
          <small id={`${hints}-expert`}>{t('settings_expert_hint')}</small>
        </p>
      </fieldset>
    </>
  );

  return (
    <main data-testid="settings-page">
      <p>
        <Link to="/">← {t('app_title')}</Link>
      </p>
      <h1><Icon name="settings" /> {t('settings_page_heading')}</h1>
      <p>
        <small>{t('settings_intro')}</small>
      </p>

      <Tabs
        ariaLabel={t('settings_tabs_aria')}
        tabs={[
          { id: 'general', label: t('settings_tab_general'), render: () => general },
          { id: 'views', label: t('settings_tab_views'), render: () => views },
          {
            id: 'automation',
            label: t('settings_tab_automation'),
            render: () => (
              <Suspense fallback={<p aria-busy="true" />}>
                <AutomationSettings />
              </Suspense>
            ),
          },
        ]}
      />
    </main>
  );
}
