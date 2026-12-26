// The columns of the file, and how it remembers what it was saved with (ADR-0109 §2, §4). Decision IDs: ADR-0109.
import { normalize } from './rows';

/** In the head of the last hidden column. */
export const FORMAT = 'talos-excel-';
export const VERSION = 1;
export const COLUMN = { system: 0, control: 1, requires: 2, component: 3, status: 4, description: 5, remarks: 6, note: 7, sspId: 8, requirementId: 9, componentId: 10, original: 11 } as const;
export const HIDDEN_HEADS = ['talos-ssp', 'talos-requirement', 'talos-component', `${FORMAT}${VERSION}`];
/** Hidden: the words for a status in the language of the file, and what they stand for. */
export const WORDS = 'talos-status';

/** A short print of a text (cyrb53): tells whether it was changed. No protection against somebody who wants to deceive. */
export function fingerprint(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const unit of normalize(text)) {
    const code = unit.codePointAt(0)!;
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
