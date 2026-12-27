// POA&M editor (ADR-0047 tabs): metadata, the items table (owner, due date, status), back-matter.
// Decision IDs: ADR-0059, ADR-0047, ADR-0040.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useUnsavedChanges } from '@/shared/unsavedChanges';
import { useI18n } from '@/shared/i18n';
import { ArtifactRepository } from '@/data/artifactRepository';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import { MetadataEditor } from '@/features/shared/MetadataEditor';
import { BackMatterEditor } from '@/features/shared/BackMatterEditor';
import { DraftOpenReferences } from '@/features/shared/references/DraftOpenReferences';
import { ArtifactHeader, SaveAction } from '@/features/shared/artifactPage/ArtifactHeader';
import { ArtifactTabs } from '@/features/shared/artifactPage/ArtifactTabs';
import { ArtifactNotFound } from '@/features/shared/artifactPage/ArtifactPage';
import { useArtifactRecord } from '@/features/shared/artifactPage/useArtifactRecord';
import { useDraftCompliance } from '@/features/shared/compliance/useCompliance';
import { DraftCompliancePanel } from '@/features/shared/compliance/DraftCompliancePanel';
import { useCatalogIndex } from '@/features/shared/useCatalogIndex';
import { poamRowsOf, poamSummary, withPoamRowPatch } from '@/data/poamRows';
import { PoamTable } from './PoamTable';
import { PoamSummaryLine } from './PoamSummaryLine';
import { PoamSourceView } from './PoamDetailPage';
import { useRiskCases } from './useRiskCases';
import { usePoamFacts } from './usePoamFacts';
import { useWorkspaceSsps } from '@/features/shared/useWorkspaceSsps';

export function PoamEditorPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { uuid = '' } = useParams();
  const { record } = useArtifactRecord<PlanOfActionAndMilestones>(
    'planOfActionAndMilestones',
    uuid,
  );
  const [draft, setDraft] = useState<PlanOfActionAndMilestones | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = useUnsavedChanges(draft);
  const index = useCatalogIndex();
  const { factsOf } = usePoamFacts();
  const risks = useRiskCases(draft, index, useWorkspaceSsps());
  const draftCompliance = useDraftCompliance('planOfActionAndMilestones', draft);
  const rows = useMemo(() => (draft ? poamRowsOf(draft, factsOf) : []), [draft, factsOf]);
  const owners = useMemo(
    () =>
      (draft?.metadata.parties ?? [])
        .filter((p) => p.type === 'person' && p.name)
        .map((p) => p.name!),
    [draft],
  );

  useEffect(() => {
    if (record) setDraft(structuredClone(record.artifact));
  }, [record]);

  if (record === undefined || (record && !draft)) return <p>{t('common_loading')}</p>;
  if (record === null || !draft) {
    return (
      <ArtifactNotFound
        listPath="/poams"
        listLabel={t('landing_feature_poams')}
        message={t('poam_not_found')}
        testId="poam-not-found"
      />
    );
  }

  async function save() {
    if (!draft || !draft.metadata.title.trim()) return;
    setSaving(true);
    try {
      const toSave = structuredClone(draft);
      await ArtifactRepository.forType<PlanOfActionAndMilestones>(
        'planOfActionAndMilestones',
      ).update(toSave.uuid, toSave);
      saved();
      navigate(`/poams/${toSave.uuid}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="document-page" data-testid="poam-editor">
      <p>
        <Link to={`/poams/${draft.uuid}`}>
          ← {draft.metadata.title || t('landing_feature_poams')}
        </Link>
      </p>
      <ArtifactHeader icon="edit" title={t('poam_edit_heading')} sticky>
        <SaveAction testId="save-poam" onSave={() => void save()} disabled={saving} />
      </ArtifactHeader>
      <DraftOpenReferences record={record} draft={draft} setDraft={setDraft} />
      <ArtifactTabs
        type="planOfActionAndMilestones"
        metadata={() => <MetadataEditor artifact={draft} onChange={setDraft} />}
        backMatter={() => <BackMatterEditor artifact={draft} onChange={setDraft} />}
        backMatterCount={draft.backMatter?.resources?.length ?? 0}
        tabs={[
          {
            id: 'source',
            label: t('tab_poam_source'),
            render: () => <PoamSourceView poam={draft} />,
          },
          {
            id: 'items',
            label: t('tab_poam_items'),
            count: rows.length,
            render: () => (
              <>
                <p>
                  <PoamSummaryLine summary={poamSummary(draft)} />{' '}
                  <small>{t('poam_editor_hint')}</small>
                </p>
                <PoamTable
                  poam={uuid}
                  metadata={draft.metadata}
                  rows={rows}
                  index={index}
                  owners={owners}
                  risks={risks}
                  risksPath={`/poams/${uuid}/risks`}
                  onEdit={(controlId, edit) =>
                    setDraft((d) => (d ? withPoamRowPatch(d, controlId, edit) : d))
                  }
                  onDecide={(change) => setDraft((d) => (d ? change(d) : d))}
                />
              </>
            ),
          },
        ]}
      />
      <DraftCompliancePanel report={draftCompliance} title={draft.metadata.title} />
    </main>
  );
}
