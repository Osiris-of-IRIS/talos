// "Resolve…" button + dialog for one unresolved reference (ADR-0054 §2/§3). The caller receives a
// `bind` function and applies it to the document holding the reference (the stored record on a
// read page, the draft in an editor): `bind(doc)` writes the chosen target's document-ids into the
// reference's back-matter resource — or records a URL as its link — and returns the href the
// referencing field must hold (PO Q2, 2026-12-14). Decision IDs: ADR-0054, ADR-0012.
import { useState } from 'react';
import { useI18n } from '@/shared/i18n';
import type { BackMatter, OscalArtifactType } from '@/models/oscalBase';
import type { StoredArtifact } from '@/data/db';
import { bindExternalUrl, bindReference } from '@/models/portableReferences';
import { Icon } from '@/shared/icon/Icon';
import { bindTargetOf, type ReferenceBinder } from './binding';
import { ResolveReferenceDialog } from './ResolveReferenceDialog';

export interface ResolveReferenceButtonProps {
  testId: string;
  href: string;
  backMatter?: BackMatter;
  baseLibraryPath?: string;
  targetTypes: readonly OscalArtifactType[];
  /** `target`: the chosen document; absent when a URL was recorded instead. */
  onBind: (bind: ReferenceBinder, target?: StoredArtifact) => void | Promise<void>;
  /** See `ResolveReferenceDialog`: documents never offered, and the last check before binding. */
  exclude?: (record: StoredArtifact) => boolean;
  admit?: (target: StoredArtifact) => Promise<true | string>;
}

export function ResolveReferenceButton(props: ResolveReferenceButtonProps) {
  const { testId, href, backMatter, baseLibraryPath, targetTypes, onBind, exclude, admit } = props;
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-testid={testId} onClick={() => setOpen(true)}>
        <Icon name="link" /> {t('resolve_ref_button')}
      </button>
      {open && (
        <ResolveReferenceDialog
          open
          onClose={() => setOpen(false)}
          href={href}
          backMatter={backMatter}
          baseLibraryPath={baseLibraryPath}
          targetTypes={targetTypes}
          onResolved={(target) => onBind((doc) => bindReference(doc, href, bindTargetOf(target)), target)}
          onExternal={(url) => onBind((doc) => bindExternalUrl(doc, href, url))}
          exclude={exclude}
          admit={admit}
        />
      )}
    </>
  );
}


