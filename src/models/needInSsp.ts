/**
 * The protection need in an SSP (ADR-0110 §7): `security-impact-level` and `security-sensitivity-level` from its assets, FIPS 199 impacts of
 * its information types. Returns the same document when it says all this already. Pure. Decision IDs: ADR-0110, ADR-0098, ADR-0108.
 */
import type { Asset } from './asset';
import { GOALS, IMPACT_LEVELS, NEED_TEXT, informationKey, needOf, type Goal, type ImpactLevel, type InformationRating } from './businessProcess';
import { highestNeed, isHighNeed } from './protectionNeed';
import type { Information, SystemCharacteristics, SystemSecurityPlan } from './ssp';
import { BOOTSTRAP_OF_ALL, TALOS_PROP, getTalosProp } from './talosProps';

export interface NeedFacts {
  /** By `assetId`. */
  assets: ReadonlyMap<string, Asset>;
  /** By `informationKey`. */
  ratings: ReadonlyMap<string, InformationRating>;
}

const IMPACT_FIELD = { confidentiality: 'confidentialityImpact', integrity: 'integrityImpact', availability: 'availabilityImpact' } as const;
const fips = (level: ImpactLevel) => `fips-199-${level}`;

/** All three or none, as OSCAL asks for. */
function impactLevel(valueOf: (goal: Goal) => string | undefined): SystemCharacteristics['securityImpactLevel'] {
  const [confidentiality, integrity, availability] = GOALS.map(valueOf);
  if (!confidentiality || !integrity || !availability) return undefined;
  return { securityObjectiveConfidentiality: confidentiality, securityObjectiveIntegrity: integrity, securityObjectiveAvailability: availability };
}

function ofAssets(assets: readonly Asset[]): SystemCharacteristics['securityImpactLevel'] {
  return impactLevel((goal) => {
    const needs = assets.map((a) => needOf(a[goal]));
    if (needs.includes('high')) return NEED_TEXT.high;
    return needs.length > 0 && needs.every(Boolean) ? NEED_TEXT.normal : undefined;
  });
}

type InformationType = Information['informationTypes'][number];

function ofInformation(types: readonly InformationType[], ratings: NeedFacts['ratings']): SystemCharacteristics['securityImpactLevel'] {
  if (types.length === 0) return undefined;
  return impactLevel((goal) => {
    const levels = types.map((type) => ratings.get(informationKey(type.title))?.impact[goal]);
    return levels.every((l) => l !== undefined) ? fips(IMPACT_LEVELS[Math.max(...levels.map((l) => IMPACT_LEVELS.indexOf(l!)))]!) : undefined;
  });
}

function withImpacts(type: InformationType, rating: InformationRating | undefined): InformationType {
  const next = { ...type };
  for (const goal of GOALS) {
    const level = rating?.impact[goal];
    if (level) next[IMPACT_FIELD[goal]] = { ...type[IMPACT_FIELD[goal]], base: fips(level) };
  }
  return next;
}

export function withNeedInSsp(ssp: SystemSecurityPlan, { assets, ratings }: NeedFacts): SystemSecurityPlan {
  const sc = ssp.systemCharacteristics;
  if (!sc) return ssp;
  const own = (ssp.systemImplementation?.inventoryItems ?? []).flatMap((item) => assets.get(item.props?.find((p) => p.name === 'asset-id')?.value ?? '') ?? []);
  const types = sc.systemInformation?.informationTypes ?? [];
  const known = own.some((a) => GOALS.some((g) => a[g]));
  const impact = known ? ofAssets(own) : ofInformation(types, ratings);
  const source = getTalosProp(sc.props, TALOS_PROP.bootstrapSource);
  const ofAll = Object.values<string | undefined>(BOOTSTRAP_OF_ALL).includes(source) && !isHighNeed(sc.securitySensitivityLevel);
  const highest = known ? highestNeed(own.map((a) => a.securitySensitivityLevel)) : ofAll ? highestNeed([...assets.values()].map((a) => a.securitySensitivityLevel)) : undefined;
  const next: SystemCharacteristics = {
    ...sc,
    ...(highest && (known || isHighNeed(highest)) ? { securitySensitivityLevel: highest } : {}),
    ...(impact ? { securityImpactLevel: impact } : {}),
    ...(types.length > 0 ? { systemInformation: { ...sc.systemInformation, informationTypes: types.map((type) => withImpacts(type, ratings.get(informationKey(type.title)))) } } : {}),
  };
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const parts = ['securitySensitivityLevel', 'securityImpactLevel', 'systemInformation'] as const;
  return parts.every((part) => same(sc[part], next[part])) ? ssp : { ...ssp, systemCharacteristics: next };
}
