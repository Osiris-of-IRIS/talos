// Effort level and required/related links of a control, from the live catalog index (ADR-0059).
// Decision IDs: ADR-0059, ADR-0016.
import { useCallback } from 'react';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { resolveControl } from '@/data/catalogResolution';
import { controlFacts, type ControlFacts } from '@/data/poamGeneration';

export function usePoamFacts(): {
  factsOf: (controlId: string) => ControlFacts | undefined;
  ready: boolean;
} {
  const index = useCatalogIndex();
  const factsOf = useCallback(
    (controlId: string) => {
      const control = index ? resolveControl(index, controlId)?.control : undefined;
      return control ? controlFacts(control) : undefined;
    },
    [index],
  );
  return { factsOf, ready: !!index };
}
