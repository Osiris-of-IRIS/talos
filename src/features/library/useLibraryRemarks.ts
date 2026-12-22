// The library documents' remarks, loaded with the page and not with the app shell (ADR-0065 §4).
// Decision IDs: ADR-0065.
import { useEffect, useState } from 'react';
import { logger } from '@/shared/logger';
import type { LibraryRemarks } from './librarySearch';

const NONE: LibraryRemarks = {};

export function useLibraryRemarks(): { remarks: LibraryRemarks; failed: boolean } {
  const [state, setState] = useState({ remarks: NONE, failed: false });
  useEffect(() => {
    let active = true;
    import('@/data/library-remarks.json').then(
      (m) => active && setState({ remarks: m.default, failed: false }),
      (e: unknown) => {
        logger.error('Library remarks could not be loaded; the search leaves them out', ['ADR-0065'], {
          error: e instanceof Error ? e.message : String(e),
        });
        if (active) setState({ remarks: NONE, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, []);
  return state;
}
