/**
 * Hints outside <Field> (ADR-0082 §2): a screen reader gets the hint with the control, or with the group, it belongs to; and
 * every field has a name. Decision IDs: ADR-0001, ADR-0082. Covers TEST-FIELD-02.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests } from '@/data/userSettingsStore';
import { Connect } from '@/features/automation/Connect';
import { SharingChoice } from '@/features/automation/SharingChoice';
import { AssessmentPlanAssistantPage } from '@/features/assessmentPlans/AssessmentPlanAssistantPage';
import { TasksTab } from '@/features/assessmentPlans/TasksTab';
import { ProfileEditorPage } from '@/features/profiles/ProfileEditorPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { IdentityImportDialog } from '@/features/shared/identity/IdentityImportDialog';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { ResolveReferenceDialog } from '@/features/shared/references/ResolveReferenceDialog';
import en from '@/locales/en.json';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { Profile } from '@/models/profile';
import { resolveTexts } from '@/shared/locales';

const text = resolveTexts(en);
const show = (element: ReactElement, at = '/') => render(<MemoryRouter initialEntries={[at]}>{element}</MemoryRouter>);
const metadata = { title: '', version: '1', oscalVersion: '1.2.3', lastModified: '2026-12-01T00:00:00Z' };
const profile: Profile = { uuid: 'p', metadata, imports: [] };

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
});

describe('settings', () => {
  it('own system, assessment months, notifications, creator', async () => {
    show(<SettingsPage />);
    expect(await screen.findByTestId('settings-ssp-this-system')).toHaveAccessibleDescription(text.settings_ssp_this_system_hint);
    expect(screen.getByTestId('settings-assessment-months-select')).toHaveAccessibleDescription(text.settings_assessment_months_hint);
    for (const id of ['settings-notify-updates', 'settings-notify-overdue']) expect(screen.getByTestId(id)).toHaveAccessibleDescription(text.settings_notify_hint);
    expect(screen.getByRole('group', { name: text.settings_creator_legend })).toHaveAccessibleDescription(text.settings_creator_hint);
  });

  it('a wrong number of months says what is wrong, a right one does not', async () => {
    const user = userEvent.setup();
    show(<SettingsPage />);
    await user.selectOptions(await screen.findByTestId('settings-assessment-months-select'), 'other');
    const months = screen.getByTestId('settings-assessment-months-input');
    expect(months).toHaveAccessibleDescription(text.settings_assessment_months_hint);
    await user.clear(months);
    await user.type(months, '500');
    expect(months).toBeInvalid();
    expect(months).toHaveAccessibleDescription(/500.*120/);
  });

  it('OSCAL details', async () => {
    show(<SettingsPage />, '/?tab=views');
    expect(await screen.findByTestId('settings-oscal-expert')).toHaveAccessibleDescription(text.settings_expert_hint);
  });
});

describe('automation', () => {
  it('which SSPs belong together', () => {
    show(<SharingChoice />);
    expect(screen.getByRole('group', { name: text.auto_sharing_legend })).toHaveAccessibleDescription(text.auto_sharing_belongs);
  });
  it('the system of this computer', () => {
    show(<Connect />);
    expect(screen.getByRole('group', { name: text.auto_system })).toHaveAccessibleDescription(text.auto_system_hint);
  });
});

describe('documents', () => {
  it('the groups of the metadata have a name and their hint', async () => {
    show(<MetadataEditor artifact={{ ...profile, metadata: { ...metadata, title: 'T' } }} onChange={vi.fn()} />);
    for (const name of ['roles', 'parties', 'responsible_parties', 'links'] as const)
      expect(screen.getByRole('group', { name: text[`md_${name}_heading`] })).toHaveAccessibleDescription(text[`md_${name}_hint`]);
    const href = screen.getByTestId('md-link-href');
    expect(href).not.toHaveAccessibleDescription();
    await userEvent.type(href, 'https://example.org');
    expect(href).toHaveAccessibleDescription(text.md_link_backmatter_hint);
  });

  it('the largest file that can be embedded', () => {
    show(<BackMatterEditor artifact={profile} onChange={vi.fn()} />);
    expect(screen.getByRole('button', { name: text.bm_embed_file })).toHaveAccessibleDescription(/\d+ MiB/);
  });

  it('the address to load a document from has a name', async () => {
    show(<ResolveReferenceDialog open href="#r" backMatter={{ resources: [{ uuid: 'r' }] }} targetTypes={['catalog']} onResolved={vi.fn()} onExternal={vi.fn()} onClose={vi.fn()} />);
    const url = await screen.findByRole('textbox', { name: text.resolve_ref_url_heading });
    expect(url).toHaveAccessibleDescription(text.resolve_ref_url_hint);
  });

  it('what each choice does with a document that is there already', () => {
    const doc = { title: 'A', version: '1', lastModified: '' };
    show(<IdentityImportDialog prompt={{ kind: 'update', incoming: doc, existing: doc } as never} onChoose={vi.fn()} />);
    expect(screen.getByTestId('identity-update')).toHaveAccessibleDescription(text.identity_dialog_update_hint);
    expect(screen.getByTestId('identity-keep-both')).toHaveAccessibleDescription(text.identity_dialog_keep_both_hint);
  });

  it('who is responsible for a task', () => {
    const plan = { uuid: 'a', metadata: { ...metadata, roles: [{ id: 'lead', title: 'Lead' }] }, tasks: [{ uuid: 't', type: 'action', title: 'Kick-off' }] };
    show(<TasksTab plan={plan as unknown as AssessmentPlan} update={vi.fn()} />);
    expect(screen.getByRole('group', { name: text.resp_heading })).toContainElement(screen.getByRole('combobox', { name: text.resp_role_for!.replace('{subject}', 'Kick-off') }));
  });
});

describe('a button says why it cannot do its work yet', () => {
  it('a profile without a title', async () => {
    show(<ProfileEditorPage />);
    const save = await screen.findByTestId('save-profile');
    expect(save).toHaveAccessibleDescription(text.profile_title_required);
    await userEvent.type(screen.getByTestId('md-title'), 'T');
    expect(save).not.toHaveAccessibleDescription();
  });
  it('an assessment run without a title', async () => {
    show(<AssessmentPlanAssistantPage />);
    const generate = await screen.findByTestId('ap-generate');
    await userEvent.clear(screen.getByTestId('ap-run-title'));
    expect(generate).toHaveAccessibleDescription(text.ap_run_title_required);
  });
});
