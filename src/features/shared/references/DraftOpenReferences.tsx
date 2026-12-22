// The open references of an editor's draft: resolving one changes the draft, saved with it (ADR-0067 §2).
import type { Dispatch, SetStateAction } from 'react';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact } from '@/models/oscalBase';
import { OpenReferences } from './OpenReferences';

interface Props<T extends OscalArtifact> {
  record: StoredArtifact<T>;
  draft: T;
  setDraft: Dispatch<SetStateAction<T | null>>;
}

export function DraftOpenReferences<T extends OscalArtifact>({ record, draft, setDraft }: Props<T>) {
  return (
    <OpenReferences
      record={{ ...record, artifact: draft }}
      onEdit={(change) =>
        setDraft((d) => {
          if (!d) return d;
          // `change` adds a resource with a new uuid; it must be applied to a fresh copy each time.
          const next = structuredClone(d);
          change(next);
          return next;
        })
      }
    />
  );
}
