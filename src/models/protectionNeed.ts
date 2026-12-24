// What BSI's security level of a control means for a system (BSI 300-1, 3.4.2). A system with normal protection need has to meet
// the controls of level "normal-SdT"; those above are additional. With a higher need they count as well, except the ones that
// are optional ("KANN"). Controls without a level (NIST, ISO) always count. Pure. Decision IDs: ADR-0098.
import type { Control } from './control';
import { SECURITY_LEVEL_NORMAL, attributeValues } from './controlAttributes';

const NOT_HIGH = new Set(['', 'normal', 'normal-sdt', 'niedrig', 'low']);

/** An organization may name its own categories; what is not known as normal is treated as high, so nothing is left out by mistake. */
export const isHighNeed = (securitySensitivityLevel: string | undefined): boolean =>
  !NOT_HIGH.has((securitySensitivityLevel ?? '').trim().toLowerCase());

export function isAdditional(control: Control, highNeed: boolean): boolean {
  const [level] = attributeValues(control, 'securityLevel');
  if (!level || level === SECURITY_LEVEL_NORMAL) return false;
  return !highNeed || attributeValues(control, 'modalVerb').includes('KANN');
}
