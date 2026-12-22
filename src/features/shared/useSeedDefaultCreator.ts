// Hook: on mount, for a genuinely new (not-yet-saved) document, seeds what the user settings say: the
// default creator (ADR-0033, ADR-0041) if configured and the version strategy (ADR-0072) — a no-op for an
// existing document being edited (isNew=false).
import { useEffect } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { loadUserSettings } from '@/data/userSettingsStore';
import { applyDocumentDefaults } from '@/data/documentDefaults';
import type { OscalArtifact } from '@/models/oscalBase';

export function useSeedDefaultCreator<T extends OscalArtifact>(
  isNew: boolean,
  setDraft: Dispatch<SetStateAction<T | null>>,
): void {
  useEffect(() => {
    if (!isNew) return;
    let active = true;
    void loadUserSettings().then((settings) => {
      if (!active) return;
      setDraft((prev) => (prev ? applyDocumentDefaults(prev, settings) : prev));
    });
    return () => {
      active = false;
    };
  }, [isNew, setDraft]);
}
