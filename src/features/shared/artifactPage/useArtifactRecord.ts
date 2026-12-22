// Loads one stored artifact by uuid for a read page or editor (ADR-0047 §1) — replaces the copy of
// this effect every detail page had. `undefined` while loading, `null` when not found; `reload()`
// re-reads it (e.g. after "Update from the library", ADR-0046). Decision IDs: ADR-0047, ADR-0004.
import { useCallback, useEffect, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifactType } from '@/models/oscalBase';

export function useArtifactRecord<T>(type: OscalArtifactType, uuid: string) {
  const [record, setRecord] = useState<StoredArtifact<T> | null | undefined>(undefined);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    void ArtifactRepository.forType<T>(type)
      .get(uuid)
      .then((r) => {
        if (active) setRecord(r ?? null);
      });
    return () => {
      active = false;
    };
  }, [type, uuid, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  return { record, reload };
}
