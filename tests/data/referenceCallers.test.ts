/**
 * Every cross-artifact reference resolves through the shared resolver (ADR-0054 §1): profile
 * imports, an SSP's import-profile, component-definition imports and control-implementation
 * sources. An adopted BSI profile's imports now resolve against adopted BSI catalogs; references
 * that only the library knows, or that several documents match, are reported as such.
 * Covers TEST-REF-03.
 */
import { describe, it, expect } from 'vitest';
import {
  resolveProfileImportReference,
  resolveProfileImportSource,
  resolveProfileControlIds,
  unresolvedProfileImportHrefs,
} from '@/data/profileImportResolution';
import { resolveImport } from '@/data/componentImportResolution';
import { buildCatalogIndex, findSourceEntry } from '@/data/catalogResolution';
import { resolveSspImportProfile, talosRuleFindings } from '@/data/talosRules';
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { BackMatter } from '@/models/oscalBase';

// adr_refs: ["ADR-0054", "ADR-0032", "ADR-0040", "ADR-0014", "ADR-0024"]

const RFC = 'https://www.ietf.org/rfc/rfc9562';
const KERNEL_DOC_ID = '870cdae4-9c16-4e96-a357-40b02c02b34c';
const KERNEL_PATH = 'control_layer/Kernel/BSI-Stand-der-Technik-Kernel-catalog.json';
const LKS_PROFILE_PATH = 'control_layer/Lieferkettensicherheit/sources/profiles/Lieferkettensicherheit-profile.json';

const BSI_IMPORT_BM: BackMatter = {
  resources: [
    {
      uuid: '410dc27a-eec8-4b6e-96a4-fd6d0e93f48e',
      title: 'BSI Stand der Technik Kernel',
      rlinks: [{ href: '../../../Kernel/BSI-Stand-der-Technik-Kernel-catalog.json', mediaType: 'application/oscal.catalog+json' }],
      documentIds: [{ identifier: KERNEL_DOC_ID, scheme: RFC }],
    },
  ],
};

const kernel: StoredArtifact<Catalog> = {
  uuid: 'rec-kernel',
  type: 'catalog',
  origin: 'user',
  createdAt: '',
  updatedAt: '',
  identity: { libraryPath: KERNEL_PATH },
  artifact: {
    uuid: 'kernel-root',
    metadata: { title: 'BSI Stand der Technik Kernel', version: '1', oscalVersion: '1.2.3', documentIds: [{ identifier: KERNEL_DOC_ID, scheme: RFC }] },
    controls: [{ id: 'ASST.2.3', title: 'A' }, { id: 'BES.1.1', title: 'B' }],
  } as Catalog,
};

const bsiProfile: StoredArtifact<Profile> = {
  uuid: 'rec-lks',
  type: 'profile',
  origin: 'user',
  createdAt: '',
  updatedAt: '',
  identity: { libraryPath: LKS_PROFILE_PATH },
  artifact: {
    uuid: 'lks-root',
    metadata: { title: 'Lieferkettensicherheit', version: '1', oscalVersion: '1.2.3' },
    imports: [{ href: '#410dc27a-eec8-4b6e-96a4-fd6d0e93f48e', includeControls: [{ withIds: ['ASST.2.3'] }] }],
    backMatter: BSI_IMPORT_BM,
  },
};

describe('profile imports', () => {
  it('an adopted BSI profile’s import resolves to the adopted Kernel catalog (document-id)', () => {
    const imp = bsiProfile.artifact.imports[0]!;
    expect(resolveProfileImportSource(imp, BSI_IMPORT_BM, [kernel], [bsiProfile])).toEqual({ type: 'catalog', item: kernel });
    expect(unresolvedProfileImportHrefs(bsiProfile.artifact.imports, BSI_IMPORT_BM, [kernel], [bsiProfile])).toEqual([]);
  });

  it('…and the profile’s controls resolve through it', () => {
    expect(resolveProfileControlIds(bsiProfile.artifact, [kernel], [bsiProfile]).controlIds).toEqual(['ASST.2.3']);
  });

  it('the relative rlink resolves against the importing profile’s library path when the catalog has no document-id', () => {
    const noId: StoredArtifact<Catalog> = {
      ...kernel,
      artifact: { ...kernel.artifact, metadata: { ...kernel.artifact.metadata, documentIds: undefined } },
    };
    const bm: BackMatter = { resources: [{ ...BSI_IMPORT_BM.resources![0]!, documentIds: undefined, title: 'renamed' }] };
    const imp = bsiProfile.artifact.imports[0]!;
    expect(resolveProfileImportSource(imp, bm, [noId], [], LKS_PROFILE_PATH)?.item).toBe(noId);
    // Through the controls path the base comes from the importing profile's own record.
    const withBm: StoredArtifact<Profile> = { ...bsiProfile, artifact: { ...bsiProfile.artifact, backMatter: bm } };
    expect(resolveProfileControlIds(withBm.artifact, [noId], [withBm]).controlIds).toEqual(['ASST.2.3']);
  });

  it('reports a library-only target (offer to adopt) and ambiguity (let the user choose)', () => {
    const imp = bsiProfile.artifact.imports[0]!;
    const lib = resolveProfileImportReference(imp, BSI_IMPORT_BM, [], [], LKS_PROFILE_PATH);
    expect(lib).toMatchObject({ status: 'resolved', match: { kind: 'library', type: 'catalog' } });
    expect(resolveProfileImportSource(imp, BSI_IMPORT_BM, [], [])).toBeUndefined();

    const twin = { ...kernel, uuid: 'rec-kernel-2' };
    expect(resolveProfileImportReference(imp, BSI_IMPORT_BM, [kernel, twin], []).status).toBe('ambiguous');
    expect(resolveProfileImportSource(imp, BSI_IMPORT_BM, [kernel, twin], [])).toBeUndefined();
  });
});

describe('SSP import-profile', () => {
  const profile: StoredArtifact<Profile> = {
    uuid: 'rec-p',
    type: 'profile',
    origin: 'user',
    createdAt: '',
    updatedAt: '',
    artifact: {
      uuid: 'p-root',
      metadata: { title: 'Ours', version: '1', oscalVersion: '1.2.3', documentIds: [{ identifier: 'doc-p', scheme: RFC }] },
      imports: [],
    },
  };
  const bm: BackMatter = { resources: [{ uuid: 'r', documentIds: [{ identifier: 'doc-p', scheme: RFC }] }] };

  it('resolves a portable (exported, re-imported) reference by the profile’s document-id', () => {
    expect(resolveSspImportProfile({ href: '#r' }, bm, [profile])).toEqual({ status: 'workspace', profile });
  });

  it('a profile only the BSI library knows is reported as "library" and stays non-compliant until adopted', () => {
    const lksBm: BackMatter = { resources: [{ uuid: 'r', documentIds: [{ identifier: '4d2f44da-dd24-4adb-9e27-515f0d1fd9d5' }], rlinks: [{ href: 'x', mediaType: 'application/oscal.profile+json' }] }] };
    const r = resolveSspImportProfile({ href: '#r' }, lksBm, []);
    expect(r.status).toBe('library');
    const findings = talosRuleFindings('systemSecurityPlan', { importProfile: { href: '#r' }, backMatter: lksBm } as never, { profiles: [] });
    expect(findings.some((f) => f.code === 'import-profile-unresolved')).toBe(true);
  });

  it('two matching profiles are "ambiguous" and non-compliant', () => {
    const twin = { ...profile, uuid: 'rec-p2' };
    expect(resolveSspImportProfile({ href: '#r' }, bm, [profile, twin]).status).toBe('ambiguous');
  });

  it('keeps the external rule: an absolute rlink nothing matches is external', () => {
    const ext: BackMatter = { resources: [{ uuid: 'r', rlinks: [{ href: 'https://example.org/p.json' }] }] };
    expect(resolveSspImportProfile({ href: '#r' }, ext, [])).toEqual({ status: 'external', uri: 'https://example.org/p.json' });
  });
});

describe('component-definition imports and control sources', () => {
  it('a component-definition import resolves by document-id', () => {
    const target: StoredArtifact<ComponentDefinition> = {
      uuid: 'rec-cd',
      type: 'componentDefinition',
      origin: 'user',
      createdAt: '',
      updatedAt: '',
      artifact: { uuid: 'cd-root', metadata: { title: 'Keycloak', version: '1', oscalVersion: '1.2.3', documentIds: [{ identifier: 'doc-cd' }] } } as ComponentDefinition,
    };
    const bm: BackMatter = { resources: [{ uuid: 'r', documentIds: [{ identifier: 'doc-cd' }] }] };
    expect(resolveImport({ href: '#r' }, bm, [target])).toBe(target);
  });

  it('a control-implementation source resolves by document-id (catalog index carries identity)', () => {
    const index = buildCatalogIndex([kernel]);
    const bm: BackMatter = { resources: [{ uuid: 'r', documentIds: [{ identifier: KERNEL_DOC_ID }] }] };
    expect(findSourceEntry(index, '#r', bm)?.uuid).toBe('rec-kernel');
    // The bare-uuid source form keeps working.
    expect(findSourceEntry(index, 'rec-kernel')?.uuid).toBe('rec-kernel');
  });
});
