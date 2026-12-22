// BSI's taxonomy mapping for the open catalog (ADR-0070). Decision IDs: ADR-0070.
import { useEffect, useState } from 'react';
import { TAXONOMY_DECISION_IDS, loadTaxonomy } from '@/data/taxonomyLoader';
import type { Catalog } from '@/models/catalog';
import type { Taxonomy } from '@/models/taxonomy';
import { logger } from '@/shared/logger';

/** The catalog's mapping, or undefined while it loads and when there is none. */
export function useTaxonomy(catalog: Catalog): Taxonomy | undefined {
  const [taxonomy, setTaxonomy] = useState<Taxonomy>();
  useEffect(() => {
    let active = true;
    setTaxonomy(undefined);
    loadTaxonomy(catalog).then(
      (loaded) => active && setTaxonomy(loaded?.taxonomy),
      // Extra information: the page works without it, and the loader has reported the failure.
      (e: unknown) =>
        logger.error('BSI taxonomy not available', TAXONOMY_DECISION_IDS, { error: e instanceof Error ? e.message : String(e) }),
    );
    return () => {
      active = false;
    };
  }, [catalog]);
  return taxonomy;
}
