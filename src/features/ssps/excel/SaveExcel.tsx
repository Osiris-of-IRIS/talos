// "Save as Excel" of an SSP, with what its filter shows, and of several from the list (ADR-0109 §3). Before that it says what the file tells
// others. Decision IDs: ADR-0109, ADR-0078, ADR-0097.
import { useEffect, useMemo, useState } from 'react';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { StoredArtifact } from '@/data/db';
import { downloadBlob, slugify } from '@/data/fileIo';
import { useAttributeFilter } from '@/features/shared/controlFilter/useAttributeFilter';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { requirementStateResolver } from '@/data/requirementState';
import { filterByAttributes } from '@/models/controlAttributes';
import type { Control } from '@/models/control';
import { utcToday } from '@/models/day';
import type { SystemSecurityPlan } from '@/models/ssp';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorMessage } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import { useToast } from '@/shared/toast';
import { filterStatusOf } from '../filterStatus';
import { useStatusFilter } from '../useStatusFilter';
import { implementationRows } from './rows';

type Ssp = StoredArtifact<SystemSecurityPlan>;

/** `only`: the requirements a filter shows. */
function SaveDialog({ records, only, onClose }: { records: readonly Ssp[] | null; only?: ReadonlySet<string>; onClose: () => void }) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const index = useCatalogIndex();
  const [busy, setBusy] = useState(false);
  const counts = useMemo(() => {
    if (!index || !records) return null;
    const controls = (some?: ReadonlySet<string>) => records.reduce((sum, r) => sum + new Set(implementationRows(r, index, some).map((row) => row.requirementUuid)).size, 0);
    const total = controls();
    return { total, count: only ? controls(only) : total };
  }, [index, records, only]);

  async function save() {
    setBusy(true);
    try {
      const { excelFile } = await import('./save');
      const { blob } = await excelFile(records!.map(({ uuid }) => ({ uuid, only })), t);
      const [first, second] = records!;
      downloadBlob(blob, `talos-${second ? `${records!.length}-ssps` : slugify(first!.artifact.metadata.title)}-${utcToday()}.xlsx`);
      onClose();
    } catch (e) {
      showToast(errorMessage(t, e), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={t('excel_save')}>
      <p>{!counts ? t('common_loading') : counts.count === 0 ? t('excel_save_none') : counts.count < counts.total ? t('excel_save_filtered', counts) : t('excel_save_what', { systems: records!.length, count: counts.count })}</p>
      <p>{t('excel_save_text')}</p>
      <p role="note">
        <Icon name="warning" /> {t('excel_save_warning')}
      </p>
      <p>
        <button type="button" data-testid="excel-save" disabled={busy || !counts?.count} onClick={() => void save()}>
          <Icon name="download" /> {t('excel_save')}
        </button>{' '}
        <button type="button" onClick={onClose}>
          {t('common_cancel')}
        </button>
      </p>
    </Modal>
  );
}

export function SaveExcelOfPage({ record, onClose }: { record: Ssp; onClose: () => void }) {
  const [status] = useStatusFilter();
  const [attributes] = useAttributeFilter();
  const index = useCatalogIndex();
  const chosen = JSON.stringify(attributes);
  const { records, only } = useMemo(() => {
    const { importProfile, backMatter, controlImplementation } = record.artifact;
    const stateOf = requirementStateResolver(index, importProfile?.href, backMatter);
    const entries = (controlImplementation?.implementedRequirements ?? []).flatMap((ir): [string, Control][] => {
      const resolved = stateOf(ir.controlId);
      return !status || filterStatusOf(ir, resolved) === status ? [[ir.uuid, resolved.control ?? { id: ir.controlId, title: ir.controlId }]] : [];
    });
    return { records: index && [record], only: new Set(filterByAttributes(entries, attributes).shown.map(([uuid]) => uuid)) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `attributes` is new on every render
  }, [record, index, status, chosen]);
  return <SaveDialog records={records} only={only} onClose={onClose} />;
}

export function SaveExcelOfList({ uuids }: { uuids: readonly string[] }) {
  const { t } = useI18n();
  const [records, setRecords] = useState<Ssp[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    void Promise.all(uuids.map((uuid) => ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').get(uuid))).then((all) => active && setRecords(all.filter((r) => r !== undefined)));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what was selected when it was opened
  }, [open]);
  return (
    <>
      <button type="button" data-testid="ssp-excel-save" onClick={() => { setRecords(null); setOpen(true); }}>
        <Icon name="download" /> {t('excel_save')}
      </button>
      {open && <SaveDialog records={records} onClose={() => setOpen(false)} />}
    </>
  );
}
