/** Small mappings, catalogs and SSPs for the tests of ADR-0073. */
import type { StoredArtifact } from '@/data/db';
import type { Catalog } from '@/models/catalog';
import type { Control } from '@/models/control';
import type { MappingCollection, MappingItem } from '@/models/mappingCollection';
import type { SystemSecurityPlan } from '@/models/ssp';

/** The catalog the fixtures' mappings name as their target. */
export const CATALOG_UUID = '77777777-0000-4000-8000-000000000001';
export const uuidOf = (n: number) => `abcdabcd-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A control as BSI writes it: UUID as id, a label, the alt-identifier. */
export const control = (label: string, n: number, status?: string): Control => ({
  id: `_${uuidOf(n)}`,
  title: `Title ${label}`,
  props: [
    { name: 'label', value: label },
    { name: 'alt-identifier', value: uuidOf(n) },
    ...(status ? [{ name: 'status', value: status }] : []),
  ],
});

export const item = (idRef: string, n?: number): MappingItem => ({
  type: 'control',
  idRef,
  ...(n ? { props: [{ name: 'alt-identifier', value: uuidOf(n) }] } : {}),
});

const stored = <T>(uuid: string, type: StoredArtifact['type'], artifact: T): StoredArtifact<T> => ({
  uuid, type, origin: 'user', createdAt: '', updatedAt: '', artifact,
});

export const catalogRecord = (controls: Control[], uuid = CATALOG_UUID): StoredArtifact<Catalog> =>
  stored(uuid, 'catalog', { uuid, metadata: { title: `Catalog ${uuid.at(-1)}`, version: '1', oscalVersion: '1.2.3' }, controls });

export function mappingRecord(
  entries: [source: string, relationship: string, targets: MappingItem[]][],
  { uuid = '77777777-0000-4000-8000-0000000000aa', title = 'Other standard', version = '1', unmapped = [] as string[] } = {},
): StoredArtifact<MappingCollection> {
  return stored(uuid, 'mappingCollection', {
    uuid,
    metadata: { title, version, oscalVersion: '1.2.3' },
    provenance: {},
    mappings: [
      {
        uuid: 'm',
        sourceResource: { type: 'catalog', href: 'other.json' },
        targetResource: { type: 'catalog', href: `#${CATALOG_UUID}` },
        maps: entries.map(([source, relationship, targets], i) => ({ uuid: `e${i}`, relationship, sources: [item(source)], targets })),
        ...(unmapped.length ? { sourceGapSummary: { uuid: 'g', unmappedControls: [{ withIds: unmapped }] } } : {}),
      },
    ],
  });
}

/** An SSP whose requirements have one by-component with the given status ('' = none). */
export function sspRecord(uuid: string, statuses: Record<string, string>): StoredArtifact<SystemSecurityPlan> {
  return stored(uuid, 'systemSecurityPlan', {
    uuid,
    metadata: { title: `SSP ${uuid}`, version: '1', oscalVersion: '1.2.3' },
    controlImplementation: {
      description: '',
      implementedRequirements: Object.entries(statuses).map(([controlId, state], i) => ({
        uuid: `${uuid}-${i}`,
        controlId,
        byComponents: state ? [{ uuid: `${uuid}-${i}-c`, componentUuid: 'c', description: 'x', implementationStatus: { state } }] : [],
      })),
    },
  } as unknown as SystemSecurityPlan);
}
