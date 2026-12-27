/** Which goals an elementary threat of BSI concerns (BSI-Standard 200-3, table 1). BSI's own file of the threats does not say it. Pure. Decision IDs: ADR-0114. */
import { GOALS, type Goal } from './businessProcess';

/** G 0.1 to G 0.47 in their order: C, I, A. */
const TABLE = 'A IA IA IA A A CIA IA IA A CIA IA C C C CA CA CIA C CIA CIA I CI A A CIA A CIA CIA CIA CIA CIA A CIA CIA CIA CI C CIA A A CI CI CIA A I CIA'.split(' ');
const LETTER: Record<Goal, string> = { confidentiality: 'C', integrity: 'I', availability: 'A' };

/** All of them for a threat that is not in the table, so nothing is left out by mistake. */
export function goalsOfThreat(id: string): Goal[] {
  const letters = TABLE[Number(/^G 0\.(\d+)$/.exec(id)?.[1]) - 1];
  return GOALS.filter((goal) => !letters || letters.includes(LETTER[goal]));
}
