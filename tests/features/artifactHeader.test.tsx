/**
 * Header of document pages and editors (ADR-0106 §1–§2). Decision IDs: ADR-0001, ADR-0047, ADR-0106. Covers TEST-HEADER-01.
 */
import { readFileSync } from 'node:fs';
import { globSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ArtifactHeader, HeaderAction, SaveAction } from '@/features/shared/artifactPage/ArtifactHeader';

const show = (header: React.ReactNode) => render(<MemoryRouter>{header}</MemoryRouter>);

it('has title and actions side by side; an action keeps its name when only its icon fits', () => {
  show(
    <ArtifactHeader icon="ssp" title="Mail">
      <HeaderAction icon="edit" label="Edit" to="/edit" testId="edit" />
      <HeaderAction icon="download" label="Download OSCAL" short="Download" onClick={() => {}} testId="load" />
    </ArtifactHeader>,
  );
  const header = screen.getByRole('heading', { level: 1, name: 'Mail' }).parentElement!;
  expect(header).toHaveClass('artifact-header');
  expect(within(header).getByRole('link', { name: 'Edit' })).toHaveAttribute('title', 'Edit');
  const load = within(header).getByRole('button', { name: 'Download OSCAL' });
  expect(load).toHaveAttribute('title', 'Download OSCAL');
  expect(load.querySelector('.action-label')).toHaveTextContent(/^Download$/);
  expect(screen.queryByTestId('artifact-more-toggle')).not.toBeInTheDocument();
});

it('puts the others behind "more", and closes it before what they open appears', async () => {
  const onAudit = vi.fn(() => expect(screen.queryByTestId('artifact-more')).toBeInTheDocument());
  show(<ArtifactHeader icon="plan" title="Plan" menu={[{ icon: 'automation', label: 'Check', onClick: onAudit, testId: 'audit' }, { icon: 'link', label: 'Viewer', href: 'https://example.org/', testId: 'viewer' }, { icon: 'poam', label: 'Risks', to: '/risks', testId: 'risks' }]} />);
  expect(screen.queryByTestId('audit')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
  expect(screen.getByTestId('viewer')).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByTestId('risks')).toHaveAttribute('href', '/risks');
  await userEvent.click(screen.getByTestId('audit'));
  expect(onAudit).toHaveBeenCalledOnce();
  expect(screen.queryByTestId('artifact-more')).not.toBeInTheDocument();
});

it('the save button says why it cannot be used', () => {
  show(<ArtifactHeader icon="edit" title="Edit" sticky><SaveAction testId="save" onSave={() => {}} disabled hint="A title is missing." /></ArtifactHeader>);
  expect(screen.getByRole('heading').parentElement).toHaveClass('artifact-header--sticky');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save' })).toHaveAccessibleDescription('A title is missing.');
});

describe('every editor of a document', () => {
  const editors = globSync('src/features/*/*EditorPage.tsx');
  it('has six', () => expect(editors).toHaveLength(6));
  it.each(editors)('%s has "Save" in the header', (file) => {
    const code = readFileSync(file, 'utf8');
    expect(code).toMatch(/<ArtifactHeader[\s\S]*?sticky[\s\S]*?<SaveAction[\s\S]*?<\/ArtifactHeader>/);
    expect(code).toContain('className="document-page"');
  });
});
