/**
 * Answer once (ADR-0102): what a component-definition says about a control fills the SSPs that use the component. Only empty places are
 * filled, only controls the SSP has, and the status stays open unless the user says one for all. Decision IDs: ADR-0001, ADR-0102, ADR-0063.
 * Covers TEST-FILL-01.
 */
import { describe, expect, it } from 'vitest';
import type { StoredArtifact } from '@/data/db';
import { withComponentFromDefinition } from '@/features/ssps/componentImport';
import { fillProposals, withFilled } from '@/features/ssps/fillSsp';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { Control } from '@/models/control';
import type { SystemSecurityPlan } from '@/models/ssp';

const metadata = (title: string) => ({ title, version: '1', oscalVersion: '1.2.3', roles: [{ id: 'maintainer', title: 'Maintainer' }], parties: [{ uuid: 'p1', type: 'person', name: 'Vendor' }] });
const controls: Record<string, Control> = {
  A: { id: 'A', title: 'A', params: [{ id: 'A_1', label: 'open' }, { id: 'A_2', label: 'fixed', values: ['by the profile'] }], parts: [{ name: 'statement', id: 'A_stm' }] },
  B: { id: 'B', title: 'B', parts: [{ name: 'statement', id: 'B_stm', parts: [{ name: 'item', id: 'B_a', props: [{ name: 'label', value: 'a.' }] }] }] },
};
const resolve = (id: string) => controls[id];
const definition = {
  uuid: 'cd', type: 'componentDefinition', origin: 'user', createdAt: '', updatedAt: '',
  artifact: {
    uuid: 'cd', metadata: metadata('Password policy'),
    components: [{
      uuid: 'k1', type: 'policy', title: 'Policy', description: 'x',
      controlImplementations: [{
        uuid: 'ci', source: '#cat', description: '', setParameters: [{ paramId: 'A_1', values: ['all'] }, { paramId: 'Z_1', values: ['elsewhere'] }],
        implementedRequirements: [
          { uuid: 'i1', controlId: 'A', description: 'Twelve characters.', setParameters: [{ paramId: 'A_1', values: ['12'] }, { paramId: 'A_2', values: ['other'] }], responsibleRoles: [{ roleId: 'maintainer', partyUuids: ['p1'] }] },
          { uuid: 'i2', controlId: 'B', description: '', statements: [{ statementId: 'B_a', uuid: 's', description: 'Part a.' }] },
          { uuid: 'i3', controlId: 'C', description: 'Not in the SSP.' },
          { uuid: 'i4', controlId: 'D', description: ' ' },
        ],
      }],
    }],
  },
} as unknown as StoredArtifact<ComponentDefinition>;

function ssp(): SystemSecurityPlan {
  const empty = {
    uuid: 's', metadata: { title: 'S', version: '1', oscalVersion: '1.2.3' }, importProfile: { href: '' }, systemCharacteristics: {}, systemImplementation: { components: [] },
    controlImplementation: { description: '', implementedRequirements: ['A', 'B', 'D'].map((controlId) => ({ uuid: `r${controlId}`, controlId })) },
  } as unknown as SystemSecurityPlan;
  return withComponentFromDefinition(empty, definition, definition.artifact.components![0]!);
}
const byOf = (s: SystemSecurityPlan, id: string) => s.controlImplementation.implementedRequirements.find((r) => r.controlId === id)!.byComponents ?? [];

describe('Filling an SSP from component-definitions (TEST-FILL-01)', () => {
  it('offers what the definition describes for controls the SSP has', () => {
    expect(fillProposals(ssp(), [definition], resolve).map((p) => [p.controlId, p.description])).toEqual([['A', 'Twelve characters.'], ['B', 'a. Part a.']]);
  });

  it('offers nothing for a control that is no longer required (ADR-0055)', () => {
    expect(fillProposals(ssp(), [definition], resolve, (id) => id !== 'A').map((p) => p.controlId)).toEqual(['B']);
  });

  it('writes description, open parameters and roles without people; no status, or the one chosen', () => {
    const draft = ssp();
    const next = withFilled(draft, fillProposals(draft, [definition], resolve));
    expect(byOf(draft, 'A')).toEqual([]);
    expect(byOf(next, 'A')).toEqual([
      { uuid: expect.any(String), componentUuid: next.systemImplementation.components[0]!.uuid, description: 'Twelve characters.', setParameters: [{ paramId: 'A_1', values: ['12'] }], responsibleRoles: [{ roleId: 'maintainer' }] },
    ]);
    expect(next.metadata.roles).toContainEqual({ id: 'maintainer', title: 'Maintainer' });
    expect(next.metadata.parties).toBeUndefined();
    expect(byOf(withFilled(draft, fillProposals(draft, [definition], resolve), 'planned'), 'A')[0]!.implementationStatus).toEqual({ state: 'planned' });
    expect(fillProposals(next, [definition], resolve)).toEqual([]);
  });

  it('never touches a description somebody wrote; fills an empty one and keeps the status and values that are there', () => {
    const draft = ssp();
    const componentUuid = draft.systemImplementation.components[0]!.uuid;
    const [a, b] = draft.controlImplementation.implementedRequirements;
    a!.byComponents = [{ uuid: 'x', componentUuid, description: 'Ours.' }];
    b!.byComponents = [{ uuid: 'y', componentUuid, description: ' ', implementationStatus: { state: 'partial' } }];
    const proposals = fillProposals(draft, [definition], resolve);
    expect(proposals.map((p) => p.controlId)).toEqual(['B']);
    expect(byOf(withFilled(draft, proposals, 'implemented'), 'B')).toEqual([{ uuid: 'y', componentUuid, description: 'a. Part a.', implementationStatus: { state: 'partial' } }]);
  });

  it('knows nothing about a component that was not imported, or whose definition is not there', () => {
    expect(fillProposals(ssp(), [], resolve)).toEqual([]);
  });
});
