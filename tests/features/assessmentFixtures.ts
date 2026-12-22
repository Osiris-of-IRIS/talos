/**
 * Shared seed for the assessment-layer component tests (ADR-0057, ADR-0058): a catalog with two
 * controls (BSI action words "aktivieren", "überprüfen"), an include-all profile over it, an SSP group
 * with a subgroup, and three SSPs: "Web 1" (compliant, in the subgroup), "Web 2" (no information type,
 * not compliant, in the group), "Mail" (compliant, in no group). K1 has BSI effort 5, K2 effort 0 and
 * requires K1 (so a POA&M lists K1 first). `storedPlan` generates and stores a
 * plan for one SSP with the given run keyword.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { loadWorkspaceIndex } from '@/data/workspaceIndex';
import { generateAssessmentPlan } from '@/data/assessmentPlanGeneration';
import { setSspGroupIds } from '@/data/sspGroupMembership';
import { OSCAL_AUTHORING_VERSION } from '@/models/oscalBase';
import type { AssessmentPlan } from '@/models/assessmentPlan';
import type { Catalog } from '@/models/catalog';
import type { Profile } from '@/models/profile';
import type { SystemSecurityPlan } from '@/models/ssp';

const AW =
  'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces/action_words.csv';
const CAT = '77777777-0000-4000-8000-000000000001';
const PROF = '77777777-0000-4000-8000-000000000002';
export const GROUP = '77777777-0000-4000-8000-0000000000a1';
const SUBGROUP = '77777777-0000-4000-8000-0000000000a2';
const R_CAT = '77777777-0000-4000-8000-0000000000c1';
const R_PROF = '77777777-0000-4000-8000-0000000000c2';
const md = (title: string) => ({
  title,
  version: '1.0',
  oscalVersion: OSCAL_AUTHORING_VERSION,
  lastModified: '2026-12-20T10:00:00Z',
});

function sspDoc(uuid: string, title: string, informationTypes: boolean): SystemSecurityPlan {
  const ssp: SystemSecurityPlan = {
    uuid,
    metadata: md(title),
    importProfile: { href: `#${R_PROF}` },
    systemCharacteristics: {
      systemIds: [{ id: uuid }],
      systemName: title,
      description: 'x',
      systemInformation: {
        informationTypes: informationTypes ? [{ title: 'Web', description: 'Web' }] : [],
      },
      status: { state: 'operational' },
      authorizationBoundary: { description: 'x' },
    },
    systemImplementation: {
      components: [
        {
          uuid: crypto.randomUUID(),
          type: 'this-system',
          title: 'This system',
          description: 'x',
          status: { state: 'operational' },
        },
      ],
    },
    controlImplementation: {
      description: 'x',
      implementedRequirements: ['K1', 'K2'].map((controlId) => ({
        uuid: crypto.randomUUID(),
        controlId,
      })),
    },
    backMatter: { resources: [{ uuid: R_PROF, documentIds: [{ identifier: PROF }] }] },
  };
  return ssp;
}

export async function seed() {
  const catalog: Catalog = {
    uuid: CAT,
    metadata: md('Kat'),
    controls: [
      {
        id: 'K1',
        title: 'Eins',
        props: [{ name: 'effort_level', value: '5' }],
        parts: [
          {
            id: 'K1_stm',
            name: 'statement',
            prose: 'K1 MUSS aktivieren.',
            props: [{ name: 'action_word', ns: AW, value: 'aktivieren' }],
          },
        ],
      },
      {
        id: 'K2',
        title: 'Zwei',
        props: [{ name: 'effort_level', value: '0' }],
        links: [{ href: '#K1', rel: 'required' }],
        parts: [
          {
            id: 'K2_stm',
            name: 'statement',
            prose: 'K2 MUSS überprüfen.',
            props: [{ name: 'action_word', ns: AW, value: 'überprüfen' }],
          },
        ],
      },
    ],
  };
  const profile: Profile = {
    uuid: PROF,
    metadata: md('Basis'),
    imports: [{ href: `#${R_CAT}`, includeAll: {} }],
    backMatter: { resources: [{ uuid: R_CAT, documentIds: [{ identifier: CAT }] }] },
  };
  await ArtifactRepository.forType<Catalog>('catalog').create({
    uuid: CAT,
    type: 'catalog',
    origin: 'user',
    artifact: catalog,
  });
  await ArtifactRepository.forType<Profile>('profile').create({
    uuid: PROF,
    type: 'profile',
    origin: 'user',
    artifact: profile,
  });
  const { getDb } = await import('@/data/db');
  const db = await getDb();
  await db.put('sspGroups', { uuid: GROUP, title: 'Webserver' });
  await db.put('sspGroups', { uuid: SUBGROUP, title: 'Extern', parentGroupUuid: GROUP });
  const good = sspDoc('77777777-0000-4000-8000-0000000000b1', 'Web 1', true);
  setSspGroupIds(good, [SUBGROUP]); // reached through the subgroup
  const bad = sspDoc('77777777-0000-4000-8000-0000000000b2', 'Web 2', false); // no information type → not compliant
  setSspGroupIds(bad, [GROUP]);
  const other = sspDoc('77777777-0000-4000-8000-0000000000b3', 'Mail', true); // not in the group
  for (const s of [good, bad, other]) {
    await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').create({
      uuid: s.uuid,
      type: 'systemSecurityPlan',
      origin: 'user',
      artifact: s,
    });
  }
  return { good, bad, other };
}

export async function storedPlan(
  keyword: string,
  sspUuid: string,
): Promise<StoredArtifact<AssessmentPlan>> {
  const ssp =
    (await ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(sspUuid))!;
  const { plan } = generateAssessmentPlan({
    ssp,
    index: await loadWorkspaceIndex(),
    filters: {},
    keyword,
    title: keyword,
    catalogs: await ArtifactRepository.forType<Catalog>('catalog').getAll(),
    profiles: await ArtifactRepository.forType<Profile>('profile').getAll(),
  });
  return ArtifactRepository.forType<AssessmentPlan>('assessmentPlan').create({
    uuid: plan.uuid,
    type: 'assessmentPlan',
    origin: 'user',
    artifact: plan,
  });
}

