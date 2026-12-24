// Results of an assessment tool from a file, in the same format as over the companion: for browsers and computers that do not allow the
// connection. The user chose the file, so it may be about every plan. Decision IDs: ADR-0092.
import { readFileAsText } from '@/data/fileIo';
import { runOperation } from './operations';

const MAX_BYTES = 5 * 1024 * 1024;

/** How many proposals it made, and which controls the plan does not have. Throws what is wrong with it. */
export async function readToolFile(file: File): Promise<{ proposed: number; unknown: string[] }> {
  if (file.size > MAX_BYTES) throw new Error('> 5 MB');
  return (await runOperation('propose_results', JSON.parse(await readFileAsText(file)), file.name, { all: true, ssps: [] })) as { proposed: number; unknown: string[] };
}
