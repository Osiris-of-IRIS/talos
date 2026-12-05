/**
 * E2E fixture helpers. Since the PO decision of 2026-12-05 a missing creator (ADR-0019) makes an
 * artifact non-compliant (TALOS rule, ADR-0040 §1a), so a fixture used as a workflow input is
 * uploaded with a creator added — the golden files themselves stay untouched.
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

export function withCreatorUpload(path: string): { name: string; mimeType: string; buffer: Buffer } {
  const doc = JSON.parse(readFileSync(path, 'utf-8')) as Record<string, { metadata: Record<string, unknown> }>;
  const root = Object.keys(doc).find((k) => k !== '$schema')!;
  const md = doc[root]!.metadata;
  const party = '0c0c0c0c-0000-4000-8000-0000000e2e01';
  md.roles = [...((md.roles as unknown[]) ?? []), { id: 'creator', title: 'Creator' }];
  md.parties = [
    ...((md.parties as unknown[]) ?? []),
    { uuid: party, type: 'person', name: 'E2E Creator', 'email-addresses': ['e2e@example.org'] },
  ];
  md['responsible-parties'] = [
    ...((md['responsible-parties'] as unknown[]) ?? []),
    { 'role-id': 'creator', 'party-uuids': [party] },
  ];
  return { name: basename(path), mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) };
}
