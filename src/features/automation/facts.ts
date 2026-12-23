// Effort and order of controls for a POA&M, outside a page. Decision IDs: ADR-0059, ADR-0092.
import { resolveControl, type CatalogIndex } from '@/data/catalogResolution';
import { controlFacts, type ControlFacts } from '@/data/poamGeneration';

export const controlFactsOf =
  (index: CatalogIndex) =>
  (controlId: string): ControlFacts | undefined => {
    const found = resolveControl(index, controlId);
    return found && controlFacts(found.control);
  };
