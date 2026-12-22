/**
 * Where an SSP component came from (ADR-0063 §1): OSCAL's `imported-from` link names the
 * component-definition through a back-matter resource, so it resolves in any workspace, offers the
 * BSI library entry when it is not there yet, and older SSPs (provenance props only) keep working.
 * Decision IDs: ADR-0001, ADR-0063, ADR-0023, ADR-0054. Covers TEST-CDSRC-01.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  bindComponentSource,
  componentDefinitionReferences,
  componentSourceKey,
  resolveComponentSource,
} from '@/data/componentSource';
import {
  componentStaleness,
  findMatchingRequirementDescription,
  importComponentFromDefinition,
  withComponentFromDefinition,
} from '@/features/ssps/componentImport';
import { createBlankSsp } from '@/features/ssps/blank';
import { parseOscalUpload } from '@/data/fileIo';
import { checkArtifactCompliance } from '@/data/complianceCheck';
import type { StoredArtifact } from '@/data/db';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { SystemSecurityPlan } from '@/models/ssp';

const upload = parseOscalUpload<ComponentDefinition>(
  readFileSync(join(__dirname, 'bsi/passwortrichtlinie-component_definition.json'), 'utf-8'),
).record;
const LIBRARY_PATH = 'implementation_layer/Passwortrichtlinie/Passwortrichtlinie-component_definition.json';
const DOCUMENT_ID = '4f91cd96-26fa-475b-9f59-32674a745671';

/** The BSI file as adopted: a workspace uuid of its own (ADR-0005). */
function adopted(uuid = '11111111-1111-4111-8111-111111111111'): StoredArtifact<ComponentDefinition> {
  return {
    ...upload,
    uuid,
    origin: 'user',
    artifact: { ...upload.artifact, uuid },
    identity: { libraryPath: LIBRARY_PATH, sourceUuids: [upload.uuid] },
  };
}
const source = upload.artifact.components!.find((c) => c.title === 'Passwortrichtlinie')!;
const manager = upload.artifact.components!.find((c) => c.title === 'Bereitgestellter Passwortmanager')!;

const wired = (record = adopted()) => withComponentFromDefinition(createBlankSsp(), record, source);
const only = (ssp: SystemSecurityPlan) => ssp.systemImplementation.components.at(-1)!;

describe('importing a component', () => {
  it('links it to its component-definition by document-id, with the library file as link', () => {
    const ssp = wired();
    const link = only(ssp).links?.find((l) => l.rel === 'imported-from');
    expect(link?.resourceFragment).toBe(source.uuid);
    const resource = ssp.backMatter!.resources!.find((r) => `#${r.uuid}` === link?.href)!;
    expect(resource.documentIds?.map((d) => d.identifier)).toEqual([DOCUMENT_ID]);
    expect(resource.rlinks?.[0]?.href).toContain('Passwortrichtlinie-component_definition.json');
  });

  it('uses one resource for several components of one component-definition and changes no input', () => {
    const first = wired();
    const before = structuredClone(first);
    const second = withComponentFromDefinition(first, adopted(), manager);
    expect(first).toEqual(before);
    expect(second.backMatter!.resources).toHaveLength(1);
    expect(second.systemImplementation.components).toHaveLength(first.systemImplementation.components.length + 1);
  });

  it('stays schema-valid', async () => {
    const report = await checkArtifactCompliance('systemSecurityPlan', wired());
    expect(report.issues.filter((i) => i.pointer.includes('/system-implementation') || i.pointer.includes('/back-matter'))).toEqual([]);
  });
});

describe('resolving the source', () => {
  it('finds the component-definition although it was adopted anew under another uuid', () => {
    const ssp = wired();
    const again = adopted('22222222-2222-4222-8222-222222222222');
    // Not even the uuid the file came with: only the document-id is left to match.
    delete again.identity;
    const r = resolveComponentSource(only(ssp), ssp.backMatter, [again]);
    expect(r?.status === 'workspace' && r.record.uuid).toBe(again.uuid);
    expect(componentStaleness(only(ssp), [again], ssp.backMatter)).toBe('fresh');
    expect(findMatchingRequirementDescription(only(ssp), '_af5ba77a-8d77-4a4f-8842-23ba9dedb829', [again], ssp.backMatter)).toBeTruthy();
  });

  it('names the BSI library entry when the workspace does not have it', () => {
    const ssp = wired();
    const r = resolveComponentSource(only(ssp), ssp.backMatter, []);
    expect(r?.status === 'library' && r.entry.path).toBe(LIBRARY_PATH);
    expect(componentStaleness(only(ssp), [], ssp.backMatter)).toBe('missing');
  });

  it('keeps older SSPs working: provenance props without a link', () => {
    const record = adopted();
    const old = importComponentFromDefinition(record.uuid, source);
    expect(old.links).toBeUndefined();
    expect(resolveComponentSource(old, undefined, [record])?.status).toBe('workspace');
    expect(resolveComponentSource(old, undefined, [])?.status).toBe('unresolved');
  });

  it('is undefined for a component that was not imported', () => {
    expect(resolveComponentSource({ uuid: 'x', type: 'software', title: 't', description: 'd', status: { state: 'operational' } }, undefined, [])).toBeUndefined();
  });

  it('prefers the exact record over another stored version of the same document', () => {
    const mine = adopted();
    const other = adopted('33333333-3333-4333-8333-333333333333');
    const ssp = wired(mine);
    const r = resolveComponentSource(only(ssp), ssp.backMatter, [other, mine]);
    expect(r?.status === 'workspace' && r.record.uuid).toBe(mine.uuid);
  });

  it('gives the same key to a portable and a workspace reference to one component-definition', () => {
    const record = adopted();
    const shipped = wired(upload); // refers by the uuid the BSI file came with
    const local = wired(record);
    expect(componentSourceKey(only(shipped), shipped.backMatter, [record])).toBe(record.uuid);
    expect(componentSourceKey(only(local), local.backMatter, [record])).toBe(record.uuid);
  });
});

describe('componentDefinitionReferences', () => {
  it('lists each component-definition once with the components taken from it', () => {
    const record = adopted();
    const ssp = withComponentFromDefinition(wired(record), record, manager);
    const refs = componentDefinitionReferences(ssp, []);
    expect(refs).toHaveLength(1);
    expect(refs[0]!.components.map((c) => c.title)).toEqual(['Passwortrichtlinie', 'Bereitgestellter Passwortmanager']);
    expect(refs[0]!.title).toBe(upload.artifact.metadata.title);
    expect(refs[0]!.resolution.status).toBe('library');
  });

  it('ignores components that were not imported', () => {
    expect(componentDefinitionReferences(createBlankSsp(), [])).toEqual([]);
  });

  it('remembers the version the user chose when several are stored', () => {
    const a = adopted('44444444-4444-4444-8444-444444444444');
    const b = adopted('55555555-5555-4555-8555-555555555555');
    const ssp = wired(upload);
    const [ref] = componentDefinitionReferences(ssp, [a, b]);
    expect(ref!.resolution.status).toBe('ambiguous');
    const draft = structuredClone(ssp);
    bindComponentSource(draft, ref!, () => ref!.href, b);
    const r = resolveComponentSource(only(draft), draft.backMatter, [a, b]);
    expect(r?.status === 'workspace' && r.record.uuid).toBe(b.uuid);
  });
});
