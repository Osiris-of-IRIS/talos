/**
 * Artifact identity and versioning — pure decisions (ADR-0043): identity keys from
 * `metadata.document-ids` (scheme + identifier), fallback to the document uuid and then the BSI
 * library path, publisher document-ids are authoritative, "same version" = equal `version` and the
 * same `last-modified` instant, conflicting matches, the TALOS document-id scheme.
 * Golden scenarios: tests/data/identity/scenarios.json.
 * Covers TEST-IDENT-01.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseOscalDocument } from '@/models/envelope';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact } from '@/models/oscalBase';
import {
  TALOS_DOCUMENT_ID_SCHEME,
  LEGACY_TALOS_DOCUMENT_ID_SCHEME,
  isLegacyTalosDocumentId,
  decideIdentity,
  documentIdKey,
  groupByIdentity,
  isOlderVersion,
  matchIdentity,
  mergeDocumentIds,
  sameVersion,
  withTalosDocumentId,
} from '@/models/artifactIdentity';
import scenarios from '../data/identity/scenarios.json';

const IDENTITY_DIR = join(__dirname, '../data/identity');

function fixture(name: string): OscalArtifact {
  const text = readFileSync(join(IDENTITY_DIR, name), 'utf8');
  return parseOscalDocument<OscalArtifact>(JSON.parse(text)).artifact;
}

function stored(
  artifact: OscalArtifact,
  extra: Partial<StoredArtifact<OscalArtifact>> = {},
): StoredArtifact<OscalArtifact> {
  return {
    uuid: artifact.uuid,
    type: 'catalog',
    origin: 'imported',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    artifact,
    ...extra,
  };
}

describe('golden identity scenarios (tests/data/identity/scenarios.json)', () => {
  for (const s of scenarios.scenarios) {
    it(s.name, () => {
      const records = s.stored.map((name) => stored(fixture(name)));
      const decision = decideIdentity(fixture(s.incoming), records);
      expect(decision.kind).toBe(s.decision);
      expect(decision.kind === 'new' ? null : decision.tier).toBe(s.tier);
    });
  }
});

describe('identity keys', () => {
  it('compares the identifier only, whatever the scheme (ADR-0046 §1); trims, lower-cases uuid identifiers', () => {
    expect(
      documentIdKey({
        scheme: ' https://x ',
        identifier: ' ABCDEF00-0000-4000-8000-000000000001 ',
      }),
    ).toBe(
      documentIdKey({ scheme: 'https://x', identifier: 'abcdef00-0000-4000-8000-000000000001' }),
    );
    expect(documentIdKey({ identifier: 'a' })).toBe(documentIdKey({ scheme: 'https://x', identifier: 'a' }));
    expect(documentIdKey({ scheme: 'http://www.ietf.org/rfc/rfc4122', identifier: 'a' })).toBe(
      documentIdKey({ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: 'a' }),
    );
    expect(documentIdKey({ scheme: 'https://x', identifier: 'Alpha' })).not.toBe(
      documentIdKey({ scheme: 'https://x', identifier: 'alpha' }),
    );
  });

  it('matches on any shared document-id when several exist', () => {
    const a = fixture('alpha-v1.json');
    a.metadata.documentIds = [
      { scheme: 'https://other.example/', identifier: 'zzz' },
      { scheme: 'https://example.org/oscal/document-ids', identifier: 'alpha' },
    ];
    const m = matchIdentity(fixture('alpha-v2.json'), [stored(a)]);
    expect(m.tier).toBe('document-id');
    expect(m.matches).toHaveLength(1);
  });

  it('publisher document-ids are authoritative: same uuid but different publisher ids = different documents', () => {
    const a = fixture('alpha-v1.json');
    const lookalike = fixture('alpha-lookalike.json');
    lookalike.uuid = a.uuid; // a coincidental uuid clash
    expect(decideIdentity(lookalike, [stored(a)]).kind).toBe('new');
  });

  it('a TALOS document-id does not veto the uuid fallback when the file has no document-id', () => {
    const a = withTalosDocumentId(
      fixture('no-document-id.json'),
      'ffffffff-0000-4000-8000-000000000001',
    );
    const m = matchIdentity(fixture('no-document-id.json'), [stored(a)]);
    expect(m.tier).toBe('uuid');
  });

  it('ADR-0046 §2: a TALOS RFC 9562 id vetoes like any publisher id (PO Q4); the legacy TALOS scheme never does', () => {
    const incoming = fixture('no-document-id.json');
    incoming.metadata.documentIds = [{ scheme: 'https://www.ietf.org/rfc/rfc9562', identifier: 'other-tool-id' }];
    const modern = withTalosDocumentId(fixture('no-document-id.json'), 'ffffffff-0000-4000-8000-000000000001');
    expect(matchIdentity(incoming, [stored(modern)]).tier).toBeNull();
    const legacy = fixture('no-document-id.json');
    legacy.metadata.documentIds = [
      { scheme: LEGACY_TALOS_DOCUMENT_ID_SCHEME, identifier: 'ffffffff-0000-4000-8000-000000000001' },
    ];
    expect(matchIdentity(incoming, [stored(legacy)]).tier).toBe('uuid');
    expect(isLegacyTalosDocumentId(legacy.metadata.documentIds[0]!)).toBe(true);
  });

  it('a legacy TALOS-scheme id still matches the same identifier under the new scheme (no migration, PO Q5)', () => {
    const legacy = fixture('no-document-id.json');
    legacy.metadata.documentIds = [
      { scheme: LEGACY_TALOS_DOCUMENT_ID_SCHEME, identifier: 'D1000000-0000-4000-8000-000000000001' },
    ];
    const reexport = withTalosDocumentId({ ...fixture('no-document-id.json'), uuid: 'e1000000-0000-4000-8000-000000000009' }, 'd1000000-0000-4000-8000-000000000001');
    expect(matchIdentity(reexport, [stored(legacy)]).tier).toBe('document-id');
  });

  it('uuid fallback also matches the uuids a record was loaded from (identity sidecar), not only its own', () => {
    const a = fixture('no-document-id.json');
    const rec = stored(
      { ...a, uuid: '99999999-0000-4000-8000-000000000001' },
      {
        uuid: '99999999-0000-4000-8000-000000000001',
        identity: { sourceUuids: [a.uuid] },
      },
    );
    expect(matchIdentity(fixture('no-document-id.json'), [rec]).tier).toBe('uuid');
  });

  it('falls back to the library path last; the uuid tier wins over it', () => {
    const adopted = stored(
      { ...fixture('no-document-id.json'), uuid: '99999999-0000-4000-8000-000000000002' },
      {
        uuid: '99999999-0000-4000-8000-000000000002',
        identity: {
          sourceUuids: ['00000000-0000-4000-8000-00000000dead'],
          libraryPath: 'control_layer/X/x-catalog.json',
        },
      },
    );
    const nextVersion = fixture('no-document-id-v2.json');
    expect(matchIdentity(nextVersion, [adopted]).tier).toBeNull();
    const byPath = matchIdentity(nextVersion, [adopted], 'control_layer/X/x-catalog.json');
    expect(byPath.tier).toBe('library-path');
    expect(decideIdentity(nextVersion, [adopted], 'control_layer/X/x-catalog.json').kind).toBe(
      'other-version',
    );
    expect(decideIdentity(nextVersion, [adopted], 'control_layer/Y/y-catalog.json').kind).toBe(
      'new',
    );
  });
});

describe('version comparison', () => {
  it('same version = equal metadata.version and the same last-modified instant', () => {
    const v1 = fixture('alpha-v1.json').metadata;
    expect(sameVersion(v1, fixture('alpha-v1-reexport.json').metadata)).toBe(true);
    expect(sameVersion(v1, { ...v1, lastModified: '2026-11-01T11:00:00+01:00' })).toBe(true);
    expect(sameVersion(v1, { ...v1, lastModified: '2026-11-01T10:00:01Z' })).toBe(false);
    expect(sameVersion(v1, { ...v1, version: '1.0.1' })).toBe(false);
    expect(sameVersion(v1, { ...v1, version: ' 1.0.0 ' })).toBe(true);
    // unparseable timestamps compare as text
    expect(
      sameVersion({ version: '1', lastModified: 'x' }, { version: '1', lastModified: 'x' }),
    ).toBe(true);
    expect(
      sameVersion({ version: '1', lastModified: 'x' }, { version: '1', lastModified: 'y' }),
    ).toBe(false);
  });

  it('BSI nanosecond timestamps compare exactly (not rounded to milliseconds), across offsets', () => {
    const a = { version: 'v', lastModified: '2026-11-19T08:31:54.77802707Z' };
    expect(sameVersion(a, { ...a })).toBe(true);
    expect(
      sameVersion(a, { version: 'v', lastModified: '2026-11-19T09:31:54.778027070+01:00' }),
    ).toBe(true);
    expect(sameVersion(a, { version: 'v', lastModified: '2026-11-19T08:31:54.77802708Z' })).toBe(
      false,
    );
    expect(isOlderVersion(a, { version: 'v', lastModified: '2026-11-19T08:31:54.77802708Z' })).toBe(
      true,
    );
    expect(isOlderVersion({ version: 'v', lastModified: '2026-11-18T08:31:54.77802707Z' }, a)).toBe(
      true,
    );
    expect(isOlderVersion(a, a)).toBe(false);
  });

  it('flags an incoming document older than the stored one', () => {
    const d = decideIdentity(fixture('alpha-v1.json'), [stored(fixture('alpha-v2.json'))]);
    expect(d.kind).toBe('other-version');
    expect(d.kind === 'other-version' && d.incomingOlder).toBe(true);
    const n = decideIdentity(fixture('alpha-v2.json'), [stored(fixture('alpha-v1.json'))]);
    expect(n.kind === 'other-version' && n.incomingOlder).toBe(false);
  });

  it('a same-version match wins over other matches (nothing to write)', () => {
    const d = decideIdentity(fixture('alpha-v1.json'), [
      stored(fixture('alpha-v2.json')),
      stored(fixture('alpha-v1.json')),
    ]);
    expect(d.kind).toBe('same-version');
    expect(d.kind === 'same-version' && d.existing.artifact.metadata.version).toBe('1.0.0');
  });

  it('two matches, neither the same version = conflict listing both', () => {
    const v2 = stored(fixture('alpha-v2.json'));
    const v1 = stored(fixture('alpha-v1.json'));
    const incoming = { ...fixture('alpha-v2.json'), uuid: '12345678-0000-4000-8000-000000000001' };
    incoming.metadata = { ...incoming.metadata, version: '3.0.0' };
    const d = decideIdentity(incoming, [v1, v2]);
    expect(d.kind).toBe('conflict');
    expect(d.kind === 'conflict' && d.matches.map((m) => m.uuid).sort()).toEqual(
      [v1.uuid, v2.uuid].sort(),
    );
  });
});

describe('TALOS document-id', () => {
  it('adds one only when the document has none, in the RFC 9562 scheme BSI uses, without touching anything else', () => {
    const a = fixture('no-document-id.json');
    const withId = withTalosDocumentId(a, a.uuid);
    expect(withId.metadata.documentIds).toEqual([
      { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: a.uuid },
    ]);
    expect(TALOS_DOCUMENT_ID_SCHEME).toBe('https://www.ietf.org/rfc/rfc9562');
    expect(LEGACY_TALOS_DOCUMENT_ID_SCHEME).toBe('https://osiris-of-iris.github.io/talos/ns/document-id');
    expect(withId.metadata.lastModified).toBe(a.metadata.lastModified);
    expect(a.metadata.documentIds).toBeUndefined(); // input not mutated
    const pub = fixture('alpha-v1.json');
    expect(withTalosDocumentId(pub, 'x').metadata.documentIds).toEqual(pub.metadata.documentIds);
  });

  it('merges document-id lists without duplicates (same identifier = duplicate, whatever the scheme), first list first', () => {
    expect(
      mergeDocumentIds(
        [{ scheme: 'https://a', identifier: '1' }],
        [
          { scheme: 'https://a ', identifier: '1' },
          { scheme: 'https://b', identifier: '1' },
          { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: '2' },
        ],
      ),
    ).toEqual([
      { scheme: 'https://a', identifier: '1' },
      { scheme: TALOS_DOCUMENT_ID_SCHEME, identifier: '2' },
    ]);
  });
});

describe('groupByIdentity (list badge for existing duplicates)', () => {
  it('groups records of the same document and leaves unique ones out', () => {
    const v1 = stored(fixture('alpha-v1.json'));
    const v2 = stored(fixture('alpha-v2.json'));
    const beta = stored(fixture('beta-v1.json'));
    const groups = groupByIdentity([v1, v2, beta]);
    expect(groups.get(v1.uuid)?.map((r) => r.uuid)).toEqual([v2.uuid]);
    expect(groups.get(v2.uuid)?.map((r) => r.uuid)).toEqual([v1.uuid]);
    expect(groups.has(beta.uuid)).toBe(false);
  });
});
