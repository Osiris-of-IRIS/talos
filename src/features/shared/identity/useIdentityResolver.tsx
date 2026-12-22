// The ADR-0043 identity question as a dialog: "this document is already loaded in another version"
// (update in place — recommended and focused — / keep both / cancel) and "several loaded documents
// match" (add as a separate entry / cancel; never an update). `resolve` is handed to the import, which
// awaits the user's answer. Closing the dialog, Escape or leaving the page means cancel.
// Decision IDs: ADR-0043, ADR-0012, ADR-0022.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { IdentityChoice, IdentityPrompt, IdentityResolver } from '@/data/identityImport';
import { IdentityImportDialog } from './IdentityImportDialog';

interface Pending {
  prompt: IdentityPrompt;
  done: (choice: IdentityChoice) => void;
}

export function useIdentityResolver(): { resolve: IdentityResolver; dialog: React.ReactNode } {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);

  const resolve = useCallback<IdentityResolver>(
    (prompt) =>
      new Promise<IdentityChoice>((done) => {
        pendingRef.current?.done('cancel');
        const next = { prompt, done };
        pendingRef.current = next;
        setPending(next);
      }),
    [],
  );

  const finish = useCallback((choice: IdentityChoice) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.done(choice);
  }, []);

  // A page left while asking never leaves the import hanging: it is cancelled (nothing written).
  useEffect(() => () => pendingRef.current?.done('cancel'), []);

  const dialog = pending ? (
    <IdentityImportDialog prompt={pending.prompt} onChoose={finish} />
  ) : null;
  return { resolve, dialog };
}
