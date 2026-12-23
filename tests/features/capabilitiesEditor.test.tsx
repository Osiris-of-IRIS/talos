/**
 * Capabilities and the reference catalog of a component-definition in its editor (ADR-0089, ADR-0088).
 * Decision IDs: ADR-0001, ADR-0089, ADR-0088, ADR-0047. Covers TEST-CDEF-CAP-01.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { IDBFactory } from 'fake-indexeddb';
import { _resetDbForTests } from '@/data/db';
import { ArtifactRepository } from '@/data/artifactRepository';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import { ComponentDefinitionEditorPage } from '@/features/componentDefinitions/ComponentDefinitionEditorPage';
import { createBlankComponentDefinition } from '@/features/componentDefinitions/blank';
import { BSI_PROPERTY_NS } from '@/models/bsiFindings';
import type { ComponentDefinition } from '@/models/componentDefinition';

const repo = () => ArtifactRepository.forType<ComponentDefinition>('componentDefinition');
const id = (n: number) => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const RESOURCE = id(9);

function definition(): ComponentDefinition {
  const cd = createBlankComponentDefinition();
  cd.metadata.title = 'Backup';
  cd.components = [
    {
      uuid: id(1),
      type: 'software',
      title: 'restic',
      description: 'd',
      controlImplementations: [{ uuid: id(3), source: `#${RESOURCE}`, description: 'x', implementedRequirements: [{ uuid: id(4), controlId: 'c', description: 'x' }] }],
    },
    { uuid: id(2), type: 'service', title: 'Storage', description: 'd' },
  ];
  cd.backMatter = { resources: [{ uuid: RESOURCE, title: 'Grundschutz++', rlinks: [{ href: 'https://example.org/c.json' }] }] };
  return cd;
}

async function open(cd: ComponentDefinition, tab: string) {
  await repo().create({ uuid: cd.uuid, type: 'componentDefinition', origin: 'user', artifact: cd });
  render(
    <MemoryRouter initialEntries={[`/component-definitions/${cd.uuid}/edit?tab=${tab}`]}>
      <Routes>
        <Route path="/component-definitions/:uuid/edit" element={<ComponentDefinitionEditorPage />} />
        <Route path="/component-definitions/:uuid" element={<div data-testid="landed" />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByTestId('compdef-editor');
}
async function save(user: ReturnType<typeof userEvent.setup>, uuid: string) {
  await user.click(screen.getByTestId('save-compdef'));
  await waitFor(() => expect(screen.getByTestId('landed')).toBeInTheDocument());
  return (await repo().get(uuid))!.artifact;
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  _resetDbForTests();
});

describe('capabilities', () => {
  it('adds one with components, requirements and remarks; the result is valid OSCAL', async () => {
    const user = userEvent.setup();
    const cd = definition();
    await open(cd, 'capabilities');
    await user.click(screen.getByTestId('capability-add'));
    await user.type(screen.getByTestId('capability-name'), 'Off-site backup');
    await user.type(screen.getByTestId('capability-description-textarea'), 'Copies to a second site.');
    await user.selectOptions(screen.getByTestId('capability-component-pick'), 'restic');
    await user.click(screen.getByTestId('capability-component-add'));
    await user.type(screen.getByTestId('capability-component-description'), 'Makes the backup.');
    // Each component once.
    expect(within(screen.getByTestId('capability-component-pick')).queryByRole('option', { name: 'restic' })).not.toBeInTheDocument();
    await user.click(screen.getByTestId('add-control-implementation'));
    await user.type(screen.getByTestId('capability-remarks-textarea'), 'Note');
    // An empty control implementation is no valid OSCAL; the compliance panel says so. Take it out again.
    await user.click(screen.getByRole('button', { name: /remove control.implementation/i }));

    const saved = await save(user, cd.uuid);
    expect(saved.capabilities).toMatchObject([
      { name: 'Off-site backup', description: 'Copies to a second site.', remarks: 'Note', incorporatesComponents: [{ componentUuid: id(1), description: 'Makes the backup.' }] },
    ]);
    expect((await checkArtifactCompliance('componentDefinition', saved)).issues.filter((i) => i.source === 'schema')).toEqual([]);
  });

  it('keeps what the editor does not show, and removes a capability', async () => {
    const user = userEvent.setup();
    const cd = definition();
    const props = [{ name: 'x', value: 'y', ns: 'https://example.org/ns' }];
    cd.capabilities = [
      { uuid: id(5), name: 'One', description: 'd', props, incorporatesComponents: [{ componentUuid: id(8), description: 'from another document' }] },
      { uuid: id(6), name: 'Two', description: 'd' },
    ];
    await open(cd, 'capabilities');
    const [one, two] = screen.getAllByTestId('capability');
    await user.click(within(one!).getByTestId('capability-toggle'));
    expect(within(one!).getByTestId('capability-component')).toHaveTextContent(id(8));
    await user.type(within(one!).getByTestId('capability-name'), '!');
    await user.click(within(two!).getByTestId('capability-toggle'));
    await user.click(within(two!).getByTestId('capability-delete'));
    expect((await save(user, cd.uuid)).capabilities).toEqual([{ ...cd.capabilities[0], name: 'One!' }]);
  });

  it('a component that is removed leaves its capabilities, too', async () => {
    const user = userEvent.setup();
    const cd = definition();
    cd.capabilities = [{ uuid: id(5), name: 'One', description: 'd', incorporatesComponents: [{ componentUuid: id(2), description: 'x' }] }];
    await open(cd, 'components');
    await user.click(screen.getAllByTestId('compdef-component-summary')[1]!);
    await user.click(screen.getByRole('button', { name: /remove.*Storage/i }));
    const [capability] = (await save(user, cd.uuid)).capabilities!;
    expect(capability).toEqual({ uuid: id(5), name: 'One', description: 'd' });
  });
});

it('the reference catalog is one of the sources, and none is fine (ADR-0088)', async () => {
  const user = userEvent.setup();
  const cd = definition();
  await open(cd, 'metadata');
  const select = screen.getByTestId('md-reference-catalog');
  expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['— none —', 'Grundschutz++']);
  await user.selectOptions(select, 'Grundschutz++');
  expect((await save(user, cd.uuid)).metadata.props).toContainEqual({ name: 'scope', value: `#${RESOURCE}`, ns: BSI_PROPERTY_NS });
});
