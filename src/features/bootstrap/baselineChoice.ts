// What the first step of the bootstrap assistant asks for: the style, and what the SSPs build on. Decision IDs: ADR-0111, ADR-0026, ADR-0053.
export type Methodology = 'nist' | 'bsi' | 'single-system';

export interface BaselineChoice {
  methodology: Methodology;
  /** BSI-style. */
  catalogUuid: string;
  /** NIST-style. */
  profileUuid: string;
  /** Single system: a catalog or a profile, for one asset. */
  singleSourceUuid: string;
  singleAssetId: string;
}

export const NO_BASELINE: BaselineChoice = { methodology: 'nist', catalogUuid: '', profileUuid: '', singleSourceUuid: '', singleAssetId: '' };

/** The document the SSPs build on; empty while none is chosen. */
export function sourceUuidOf(choice: BaselineChoice): string {
  if (choice.methodology === 'single-system') return choice.singleSourceUuid;
  return choice.methodology === 'nist' ? choice.profileUuid : choice.catalogUuid;
}

export const isChosen = (choice: BaselineChoice): boolean => sourceUuidOf(choice) !== '' && (choice.methodology !== 'single-system' || choice.singleAssetId !== '');
