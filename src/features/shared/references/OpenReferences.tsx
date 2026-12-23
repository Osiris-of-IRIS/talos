// The open references of a document (ADR-0067 §2): what each names, why it is open, a one-click import
// when the BSI library has it, and "Resolve…". On a read page the choice is saved in the stored
// document, in an editor (`onEdit`) it changes the draft. Decision IDs: ADR-0067, ADR-0040, ADR-0012.
import { useEffect, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import { openReferencesOf, referencesOf, type OpenReference, type ReferenceKind } from '@/data/artifactReferences';
import { wouldCreateCycle } from '@/data/componentImportResolution';
import type { GateConsumer } from '@/data/complianceCheck';
import type { StoredArtifact } from '@/data/db';
import { getLibraryManifest } from '@/data/libraryManifest';
import { useLibraryAdopt } from '@/features/library/useLibraryAdopt';
import { useInputGate } from '@/features/shared/compliance/useInputGate';
import type { ComponentDefinition } from '@/models/componentDefinition';
import type { OscalArtifact, OscalArtifactType } from '@/models/oscalBase';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { saveResolvedReference } from './binding';
import { ResolveReferenceButton } from './ResolveReferenceButton';

/** The compliance gate each reference already has where it is first picked (ADR-0040 §6). */
const CONSUMER: Record<ReferenceKind, GateConsumer> = {
  'profile-import': 'profile-import',
  'component-import': 'cdef-import',
  'control-source': 'cdef-control-implementation-source',
  'ssp-baseline': 'ssp-import-profile',
  'plan-ssp': 'assessment-plan-ssp',
  'results-plan': 'assessment-results-plan',
  'poam-ssp': 'poam-ssp',
  'poam-results': 'poam-results',
  'mapping-source': 'mapping-resource',
  'mapping-target': 'mapping-resource',
};
const NO_CANDIDATES: StoredArtifact[] = [];

interface Props {
  record: StoredArtifact<OscalArtifact>;
  /** The document or the workspace changed: load both again. */
  onChanged?: () => void;
  /** In an editor: `record` holds the draft; apply the change to it instead of saving. */
  onEdit?: (change: (draft: OscalArtifact) => void) => void;
}

export function OpenReferences({ record, onChanged, onEdit }: Props) {
  const { t } = useI18n();
  const [pool, setPool] = useState<StoredArtifact[] | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const { adoptEntry, dialog, busy } = useLibraryAdopt();
  const types = [...new Set(referencesOf(record.type, record.artifact).flatMap((r) => r.targetTypes))].join(',');
  useEffect(() => {
    if (!types) return;
    let active = true;
    void Promise.all(types.split(',').map((type) => ArtifactRepository.forType(type as OscalArtifactType).getAll())).then((lists) => {
      if (active) setPool(lists.flat());
    });
    return () => {
      active = false;
    };
  }, [types, record.uuid, record.updatedAt, refreshKey]);

  const open = pool ? openReferencesOf(record, pool, getLibraryManifest().entries) : [];
  function changed() {
    setRefreshKey((k) => k + 1);
    onChanged?.();
  }
  return (
    <>
      {open.length > 0 && (
        <section data-testid="open-references" className="artifact-warning">
          <h2>{t('open_references_heading')}</h2>
          <ul>
            {open.map((o) => (
              <OpenReferenceLine
                key={`${o.reference.kind} ${o.reference.href}`}
                open={o}
                record={record}
                pool={pool!}
                importing={busy}
                onImport={() => void adoptEntry(o.entry!).then((r) => r && changed())}
                onEdit={onEdit}
                onChanged={changed}
              />
            ))}
          </ul>
        </section>
      )}
      {dialog}
    </>
  );
}

interface LineProps {
  open: OpenReference;
  record: StoredArtifact<OscalArtifact>;
  pool: StoredArtifact[];
  importing: boolean;
  onImport: () => void;
  onEdit?: Props['onEdit'];
  onChanged: () => void;
}

function OpenReferenceLine({ open, record, pool, importing, onImport, onEdit, onChanged }: LineProps) {
  const { t } = useI18n();
  const { reference, status, title } = open;
  const gate = useInputGate(NO_CANDIDATES, CONSUMER[reference.kind]);
  // `r` may have been imported in the dialog just now, after `pool` was read.
  const cycle = (r: StoredArtifact) =>
    reference.kind === 'component-import' && wouldCreateCycle(record.uuid, r.uuid, [...pool, r] as StoredArtifact<ComponentDefinition>[]);
  return (
    <li data-testid="open-reference" data-status={status}>
      <Icon name="warning" /> {t(`open_reference_kind_${reference.kind}`)}: <strong>{title || '—'}</strong> — {t(`open_reference_${status}`)}{' '}
      {status === 'library' && (
        <button type="button" data-testid="open-reference-import" disabled={importing} onClick={onImport}>
          <Icon name="library" /> {t('ssp_cd_reference_import')}
        </button>
      )}{' '}
      <ResolveReferenceButton
        testId="open-reference-resolve"
        href={reference.href}
        backMatter={record.artifact.backMatter}
        baseLibraryPath={record.identity?.libraryPath}
        targetTypes={reference.targetTypes}
        exclude={cycle}
        admit={async (r) => {
          if (cycle(r)) return t('cdef_imports_cycle_error');
          return (await gate.admit(r)) ? true : t('resolve_ref_blocked');
        }}
        onBind={async (bind) => {
          const change = (draft: OscalArtifact) => reference.set(draft, bind(draft));
          if (onEdit) onEdit(change);
          else await saveResolvedReference(record, change);
          onChanged();
        }}
      />
      {gate.notice}
    </li>
  );
}
