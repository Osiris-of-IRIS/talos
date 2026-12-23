/**
 * OSCAL explanations beside documents, tabs, assistants and fields (ADR-0084): only with the option on, tied to their
 * field for screen readers, and every OSCAL name in them exists in the NIST schemas.
 * Covers TEST-EXPERT-03.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { OSCAL_WRAPPER_KEYS, type OscalArtifactType } from '@/models/oscalBase';
import { Field } from '@/shared/form/Field';
import { OscalNote } from '@/shared/OscalNote';
import { OSCAL_NOTES } from '@/shared/oscalNotes';
import { de, en } from '../resolvedTexts';

// adr_refs: ["ADR-0084", "ADR-0066"]

const texts: Record<'de' | 'en', Record<string, string>> = { de, en };
const expert = (showOscalDetails: boolean) => act(async () => void (await updateUserSettings({ expert: { showOscalDetails } })));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
});

describe('texts', () => {
  const schemas = readdirSync('schemas/oscal/1.2.3')
    .filter((f) => f.endsWith('_schema.json'))
    .map((f) => readFileSync(join('schemas/oscal/1.2.3', f), 'utf8'))
    .join('\n');

  it.each(['en', 'de'] as const)('%s: one short text per note, with names OSCAL knows', (language) => {
    for (const id of OSCAL_NOTES) {
      const text = texts[language][`oscal_note_${id}`];
      expect(text, id).toBeTruthy();
      expect(text!.length, `${id} is too long to stand beside a field or tab`).toBeLessThanOrEqual(id.startsWith('field_') ? 130 : 230);
      const names = [...text!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);
      expect(names.filter((name) => !schemas.includes(`"${name}"`)), id).toEqual([]);
    }
  });

  it('both languages name the same things', () => {
    const names = (language: 'en' | 'de', id: string) => [...texts[language][`oscal_note_${id}`]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!).sort();
    for (const id of OSCAL_NOTES) expect(names('de', id), id).toEqual(names('en', id));
  });

  it('every type of document has one', () => {
    for (const type of Object.keys(OSCAL_WRAPPER_KEYS)) expect(OSCAL_NOTES).toContain(`document_${type}`);
  });
});

it('a note: nothing unless asked for; names stand out as code', async () => {
  const { container } = render(<OscalNote about="tab_metadata" />);
  expect(container).toBeEmptyDOMElement();
  await expert(true);
  const note = await screen.findByTestId('oscal-note-tab_metadata');
  expect(note).toHaveTextContent(/^OSCAL: metadata is the same/);
  expect(note.querySelector('code')).toHaveTextContent('metadata');
  await expert(false);
  expect(container).toBeEmptyDOMElement();
});

it('a page: one for the document, one per tab; the same tab id says something else in another document', async () => {
  await expert(true);
  const page = (type: OscalArtifactType) => (
    <MemoryRouter>
      <ArtifactTabs
        type={type}
        metadata={() => null}
        backMatter={() => null}
        backMatterCount={0}
        tabs={[{ id: 'imports', label: 'Imports', render: () => <p>content</p> }, { id: 'bsi-rules', label: 'BSI', render: () => null }]}
      />
    </MemoryRouter>
  );
  const { rerender } = render(page('profile'));
  expect(await screen.findByTestId('oscal-note-document_profile')).toBeVisible();
  expect(screen.getByTestId('tabpanel-metadata')).toContainElement(screen.getByTestId('oscal-note-tab_metadata'));
  await userEvent.click(screen.getByTestId('tab-imports'));
  expect(screen.getByTestId('tabpanel-imports')).toHaveTextContent(/include-controls.*content/);
  await userEvent.click(screen.getByTestId('tab-bsi-rules'));
  expect(screen.getByTestId('tabpanel-bsi-rules')).toBeEmptyDOMElement();
  rerender(page('componentDefinition'));
  expect(screen.getByTestId('tabpanel-imports')).toHaveTextContent(/import-component-definitions/);
});

it('a field: beside its hint, and read out with it', async () => {
  render(
    <Field label="Boundary" hint="What belongs to it" oscal="field_authorization_boundary">
      <input />
    </Field>,
  );
  expect(screen.getByRole('textbox')).toHaveAccessibleDescription('What belongs to it');
  await expert(true);
  await screen.findByTestId('oscal-note-field_authorization_boundary');
  expect(screen.getByRole('textbox')).toHaveAccessibleDescription(/^What belongs to it OSCAL: authorization-boundary/);
});

it('a field without a hint gets one only with the option on', async () => {
  render(
    <Field label="Boundary" oscal="field_authorization_boundary">
      <input />
    </Field>,
  );
  expect(screen.getByRole('textbox')).not.toHaveAttribute('aria-describedby');
  await expert(true);
  await screen.findByTestId('oscal-note-field_authorization_boundary');
  expect(screen.getByRole('textbox')).toHaveAccessibleDescription(/authorization-boundary/);
});
