// Results of an assessment tool from a file, in the same format as over the companion: for browsers and computers that do not allow the
// connection. The user chose the file, so it may be about every plan. Decision IDs: ADR-0092.
import { readFileAsText } from '@/data/fileIo';
import { UserError } from '@/models/appMessage';
import { runOperation } from './operations';

const MAX_MIB = 5;

/** How many proposals it made, and which controls the plan does not have. Throws what is wrong with it. */
export async function readToolFile(file: File): Promise<{ proposed: number; unknown: string[] }> {
  const size = file.size / (1024 * 1024);
  if (size > MAX_MIB) throw new UserError('file-too-large', { file: file.name, size: size.toFixed(1), max: MAX_MIB }, `${file.name} is larger than ${MAX_MIB} MiB.`);
  const text = await readFileAsText(file);
  let results: unknown;
  try {
    results = JSON.parse(text);
  } catch {
    throw new UserError('json-invalid', {}, `${file.name} is not valid JSON.`);
  }
  return (await runOperation('propose_results', results, file.name, { all: true, ssps: [] })) as { proposed: number; unknown: string[] };
}
