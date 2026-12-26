/**
 * Who could do the tasks of a practice of BSI (ADR-0107): a role of the user whose title fits, else the role of OSCAL that means the task.
 * OSCAL has none for personnel, buildings, purchasing and development. Pure. Decision IDs: ADR-0107, ADR-0099.
 */
import type { Role } from './oscalBase';
import { SECURITY_OFFICER } from './roles';

/** Whoever runs the systems. With capitals, so that the English word "it" is none; the officer watches over them and is not meant. */
const IT = /^(?!.*([Ss]icherheit|[Ss]ecurity)).*\bIT\b/;
const PURCHASING = /einkauf|beschaffung|purchas|procure/i;
const OFFICER = /informationssicherheit|sicherheitsbeauftrag|information security|security officer|\bISB\b|\bCISO\b/i;

/** Titles in the order they are tried, then the role of OSCAL. */
const SUGGESTIONS: Record<string, readonly [readonly RegExp[], string?]> = {
  GC: [[OFFICER], SECURITY_OFFICER],
  ASST: [[/asset/i, IT], 'asset-administrator'],
  PERS: [[/\bpersonal/i, /human resources|\bHR\b/i]],
  BES: [[PURCHASING]],
  DLS: [[/dienstleist|lieferant|supplier|vendor/i, PURCHASING]],
  TEST: [[/änderung|\bchange\b|\btest/i, IT], 'configuration-management'],
  GEB: [[/haustechnik|gebäude|facilit/i]],
  SENS: [[/schulung|sensibilisierung|training|awareness/i, OFFICER], SECURITY_OFFICER],
  ARCH: [[/architekt|architect|\bnetz|network/i, IT], 'network-operations'],
  BER: [[/berechtigung|identity|access management/i, IT], 'asset-administrator'],
  NOT: [[/notfall|kontinuität|continuity|\bBCM\b/i, OFFICER], SECURITY_OFFICER],
  DET: [[/detektion|monitoring|\bSOC\b/i, IT], 'security-operations'],
  REA: [[/vorfall|vorfäll|incident|\bC(SI)?RT\b|\bCERT\b/i], 'incident-response'],
  KONF: [[/konfiguration|configuration/i, IT], 'configuration-management'],
  DEV: [[/^(?!personal).*(entwickl|develop)/i]],
};
export const SUGGESTED_PRACTICES: readonly string[] = Object.keys(SUGGESTIONS);

/** The id of the role; nothing where none fits. `own`: roles OSCAL does not know. */
export function suggestedRole(practice: string, own: readonly Pick<Role, 'id' | 'title'>[]): string | undefined {
  const [titles, oscal] = SUGGESTIONS[practice] ?? [[]];
  for (const title of titles) {
    const role = own.find((r) => title.test(r.title));
    if (role) return role.id;
  }
  return oscal;
}
