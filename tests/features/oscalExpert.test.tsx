/**
 * The OSCAL expert option (ADR-0066): off by default it hides the compliance badge unless the document is
 * not compliant, the "BSI rules" tab and the findings dialog after an import; checks still run.
 * Covers TEST-EXPERT-01.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ArtifactRepository } from '@/data/artifactRepository';
import { _resetDbForTests } from '@/data/db';
import { _resetUserSettingsForTests, updateUserSettings } from '@/data/userSettingsStore';
import { ComponentDefinitionsListPage } from '@/features/componentDefinitions/ComponentDefinitionsListPage';
import { ComponentDefinitionDetailPage } from '@/features/componentDefinitions/ComponentDefinitionDetailPage';
import { ComplianceBadge } from '@/features/shared/compliance/ComplianceBadge';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { BsiFindingsProvider } from '@/features/shared/bsiRules/BsiFindingsProvider';
import type { ComplianceReport } from '@/models/compliance';
import { ToastProvider } from '@/shared/toast';

// adr_refs: ["ADR-0066", "ADR-0040", "ADR-0061"]

const text = readFileSync(join(__dirname, '../data/bsi-rules/component-definition-findings.json'), 'utf8');
const issue = { pointer: '/x', path: [], code: 'required', params: {}, source: 'schema', severity: 'error' };
const report = (status: string, issues: object[] = []) => ({ status, issues }) as unknown as ComplianceReport;
const expert = (showOscalDetails: boolean) => act(async () => void (await updateUserSettings({ expert: { showOscalDetails } })));

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
  _resetUserSettingsForTests();
});

describe('compliance badge', () => {
  const cases: [string, ComplianceReport | undefined][] = [
    ['compliant', report('compliant')],
    ['compliant with warnings', report('compliant', [{ ...issue, severity: 'warning' }])],
    ['unchecked', report('unchecked')],
    ['checking', undefined],
  ];
  it.each(cases)('%s: only for experts', async (_name, r) => {
    render(<ComplianceBadge report={r} />);
    expect(screen.queryByTestId('compliance-badge')).not.toBeInTheDocument();
    await expert(true);
    expect(await screen.findByTestId('compliance-badge')).toBeInTheDocument();
  });

  it('not compliant: always, with its list of fields', async () => {
    render(<ComplianceBadge report={report('non-compliant', [issue])} />);
    await userEvent.click(screen.getByTestId('compliance-badge'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('editor panel: gone as a whole, note included, unless there is something to show', async () => {
    const { rerender } = render(<DraftCompliancePanel report={report('compliant')} title="T" />);
    expect(screen.queryByTestId('compliance-panel')).not.toBeInTheDocument();
    rerender(<DraftCompliancePanel report={report('non-compliant', [issue])} title="T" />);
    expect(screen.getByTestId('compliance-panel')).toBeInTheDocument();
    rerender(<DraftCompliancePanel report={report('compliant')} title="T" />);
    await expert(true);
    expect(await screen.findByTestId('compliance-panel')).toBeInTheDocument();
  });
});

it('BSI findings: no dialog, no tab; stored all the same and shown once the option is on', async () => {
  const app = (path: string) =>
    render(
      <ToastProvider>
        <BsiFindingsProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/cd" element={<ComponentDefinitionsListPage />} />
              <Route path="/cd/:uuid" element={<ComponentDefinitionDetailPage />} />
            </Routes>
          </MemoryRouter>
        </BsiFindingsProvider>
      </ToastProvider>,
    );
  const page = app('/cd');
  await userEvent.upload(screen.getByTestId('compdef-upload-input'), new File([text], 'x.json', { type: 'application/json' }));
  const repo = ArtifactRepository.forType('componentDefinition');
  await waitFor(async () => expect((await repo.getAll())[0]?.bsiCheck?.findings).toHaveLength(9));
  await act(async () => new Promise((r) => setTimeout(r, 50)));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  const uuid = (await repo.getAll())[0]!.uuid;
  page.unmount();
  app(`/cd/${uuid}?tab=bsi-rules`);
  await screen.findByTestId('tab-metadata');
  expect(screen.queryByTestId('tab-bsi-rules')).not.toBeInTheDocument();
  await expert(true);
  expect(await screen.findByTestId('tab-bsi-rules')).toHaveTextContent('(9)');
});
