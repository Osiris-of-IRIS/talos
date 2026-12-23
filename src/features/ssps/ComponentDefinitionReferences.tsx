// The component-definitions an SSP's components come from (ADR-0063 §2), on the read page and in the
// editor: resolved ones link to the document; one that only the BSI library has is an open reference
// with a one-click import (nothing to write in the SSP — it resolves by document-id); anything else
// offers "Resolve…" (ADR-0054 §2), whose choice the caller stores.
// Decision IDs: ADR-0063, ADR-0054, ADR-0012.
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import type { StoredArtifact } from '@/data/db';
import {
  bindComponentSource,
  componentDefinitionReferences,
  type ComponentDefinitionReference,
} from '@/data/componentSource';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useLibraryAdopt } from '@/features/library/useLibraryAdopt';
import { ResolveReferenceButton } from '@/features/shared/references/ResolveReferenceButton';
import { Icon } from '@/shared/icon/Icon';

interface Props {
  ssp: Pick<SystemSecurityPlan, 'systemImplementation' | 'backMatter'>;
  componentDefinitions: readonly StoredArtifact<ComponentDefinition>[];
  /** A definition was imported: load the workspace's component-definitions again. */
  onImported: () => void;
  /** Store a "Resolve…" choice: apply `mutate` to the SSP (record or draft). */
  onBind: (mutate: (draft: SystemSecurityPlan) => void) => void | Promise<void>;
  /** Compliance gate of a chosen document (ADR-0040): `true`, or the reason it is refused. */
  admit?: (target: StoredArtifact) => Promise<true | string>;
}

export function ComponentDefinitionReferences(props: Props) {
  const { ssp, componentDefinitions, onImported, onBind, admit } = props;
  const { t } = useI18n();
  const { adoptEntry, dialog, busy } = useLibraryAdopt();
  const references = componentDefinitionReferences(ssp, componentDefinitions);
  if (references.length === 0) return null;

  const action = (reference: ComponentDefinitionReference) => {
    const { resolution } = reference;
    if (resolution.status === 'library') {
      return (
        <button
          type="button"
          data-testid="ssp-cd-reference-import"
          disabled={busy}
          onClick={() => void adoptEntry(resolution.entry).then((r) => r && onImported())}
        >
          <Icon name="library" /> {t('ssp_cd_reference_import')}
        </button>
      );
    }
    return (
      <ResolveReferenceButton
        testId="ssp-cd-reference-resolve"
        href={reference.href}
        backMatter={ssp.backMatter}
        targetTypes={['componentDefinition']}
        admit={admit}
        onBind={async (bind, target) => {
          await onBind((draft) => bindComponentSource(draft, reference, bind, target));
          onImported();
        }}
      />
    );
  };

  return (
    <section data-testid="ssp-cd-references">
      <h3>{t('ssp_cd_references_heading')}</h3>
      <ul>
        {references.map((reference) => {
          const { resolution } = reference;
          const used = (
            <small>
              {' '}
              — {t('ssp_cd_reference_components', { titles: reference.components.map((c) => c.title).join(', ') })}
            </small>
          );
          return resolution.status === 'workspace' ? (
            <li key={reference.href} data-testid="ssp-cd-reference-resolved">
              ✓ <Link to={`/component-definitions/${resolution.record.uuid}`}>{reference.title}</Link>
              {used}
            </li>
          ) : (
            <li key={reference.href} data-testid="ssp-cd-reference-open" className="artifact-warning">
              <Icon name="warning" /> {t(`ssp_cd_reference_${resolution.status}`, { title: reference.title })}
              {used} {action(reference)}
            </li>
          );
        })}
      </ul>
      {dialog}
    </section>
  );
}
