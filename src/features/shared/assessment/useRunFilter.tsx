// The run filter shared by the assessment-layer lists (ADR-0057 §1): pick a run keyword, see only its
// artifacts, download every assessment-layer artifact of the run as one zip. Decision IDs: ADR-0057, ADR-0027.
import { useMemo, useState, type ReactNode } from 'react';
import { useI18n } from '@/shared/i18n';
import { useBulkExportDownload } from '@/features/shared/compliance/useExportDownload';
import { distinctKeywords, loadTaggedAssessmentRecords, withKeyword } from '@/data/assessmentTags';
import type { StoredArtifact } from '@/data/db';
import type { OscalArtifact } from '@/models/oscalBase';
import { Icon } from '@/shared/icon/Icon';
import { Field } from '@/shared/form/Field';

export function runZipFilename(keyword: string): string {
  const slug =
    keyword
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'run';
  return `assessment-run-${slug}.zip`;
}

/** `bar` renders the select and the run download; `extra` goes next to them when a run is picked. */
export function useRunFilter<T extends OscalArtifact>(
  items: StoredArtifact<T>[],
  testIdPrefix: string,
  extra?: (keyword: string, records: StoredArtifact<T>[]) => ReactNode,
) {
  const { t } = useI18n();
  const [keyword, setKeyword] = useState('');
  const keywords = useMemo(() => distinctKeywords(items), [items]);
  const visible = useMemo(() => withKeyword(items, keyword), [items, keyword]);
  const { requestBulkDownload, dialog } = useBulkExportDownload();

  async function downloadRun() {
    void requestBulkDownload(await loadTaggedAssessmentRecords(keyword), runZipFilename(keyword));
  }

  const bar =
    keywords.length > 0 ? (
      <div className="fields fields--bar">
        <Field label={t('ap_run_filter_label')}>
          <select
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            data-testid={`${testIdPrefix}-run-filter`}
          >
            <option value="">{t('ap_run_filter_all')}</option>
            {keywords.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </Field>
        {keyword && (
          <>
            <button
              type="button"
              onClick={() => void downloadRun()}
              data-testid={`${testIdPrefix}-run-download`}
            >
              <Icon name="download" /> {t('ap_run_download', { keyword })}
            </button>{' '}
            {extra?.(keyword, visible)}
          </>
        )}
        {dialog}
      </div>
    ) : null;

  return { keyword, visible, bar };
}
