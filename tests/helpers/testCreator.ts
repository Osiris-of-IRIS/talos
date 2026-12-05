/**
 * Test helper: give a fixture artifact a valid creator (ADR-0019). Since the PO decision of
 * 2026-12-05 a missing creator makes an artifact non-compliant (TALOS rule, ADR-0040 §1a), so it is
 * refused as a workflow input — tests that use a fixture as an input must give it a creator.
 */
import type { Metadata } from '@/models/oscalBase';

export const TEST_CREATOR_PARTY_UUID = '0c0c0c0c-0000-4000-8000-0000000c0c0c';

/** App-model metadata (camelCase) with a creator role, party (name + email) and responsible-party. */
export function withTestCreatorMetadata(md: Metadata): Metadata {
  return {
    ...md,
    roles: [...(md.roles ?? []).filter((r) => r.id !== 'creator'), { id: 'creator', title: 'Creator' }],
    parties: [
      ...(md.parties ?? []).filter((p) => p.uuid !== TEST_CREATOR_PARTY_UUID),
      { uuid: TEST_CREATOR_PARTY_UUID, type: 'person', name: 'Test Creator', emailAddresses: ['creator@example.org'] },
    ],
    responsibleParties: [
      ...(md.responsibleParties ?? []).filter((r) => r.roleId !== 'creator'),
      { roleId: 'creator', partyUuids: [TEST_CREATOR_PARTY_UUID] },
    ],
  };
}

/** An app-model artifact with a creator (copy). */
export function withTestCreator<T extends { metadata: Metadata }>(artifact: T): T {
  return { ...artifact, metadata: withTestCreatorMetadata(artifact.metadata) };
}

/** A wire-form (kebab-case) OSCAL document `{ "<wrapper>": { metadata, … } }` with a creator (copy). */
export function wireWithTestCreator<T>(doc: T): T {
  const copy = structuredClone(doc) as Record<string, { metadata: Record<string, unknown> }>;
  const root = Object.keys(copy).find((k) => k !== '$schema')!;
  const md = copy[root]!.metadata;
  md.roles = [...((md.roles as unknown[]) ?? []), { id: 'creator', title: 'Creator' }];
  md.parties = [
    ...((md.parties as unknown[]) ?? []),
    { uuid: TEST_CREATOR_PARTY_UUID, type: 'person', name: 'Test Creator', 'email-addresses': ['creator@example.org'] },
  ];
  md['responsible-parties'] = [
    ...((md['responsible-parties'] as unknown[]) ?? []),
    { 'role-id': 'creator', 'party-uuids': [TEST_CREATOR_PARTY_UUID] },
  ];
  return copy as T;
}
