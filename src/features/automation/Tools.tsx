// Results of assessment tools: from a file, or over the companion (ADR-0092). Decision IDs: ADR-0092, ADR-0058.
import { errorDetail } from '@/shared/messages';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { readToolFile } from './toolFile';

const GUIDE = 'https://github.com/osiris-of-iris/talos/blob/main/docs/automation.md';
const EXAMPLE = `{
  "plan": "S001",
  "tool": "OpenSCAP 1.4",
  "results": [
    { "control": "ARCH.2.1", "state": "not-satisfied",
      "evidence": "Port 445 is open", "date": "2027-01-05" }
  ]
}`;

export function Tools() {
  const { t } = useI18n();
  const [outcome, setOutcome] = useState<{ ok: boolean; text: string } | null>(null);
  async function onFile(file: File | null) {
    setOutcome(null);
    if (!file) return;
    try {
      const { proposed, unknown } = await readToolFile(file);
      const missing = unknown.length > 0 ? ` ${t('auto_file_unknown', { controls: unknown.slice(0, 10).join(', ') })}` : '';
      setOutcome({ ok: proposed > 0, text: t('auto_file_done', { count: proposed }) + missing });
    } catch (error) {
      setOutcome({ ok: false, text: t('auto_file_failed', { error: errorDetail(t, error) }) });
    }
  }
  return (
    <>
      <p>{t('auto_tools_intro')}</p>
      <section>
        <h2>{t('auto_file_heading')}</h2>
        <FileField label={t('auto_file_label')} accept=".json,application/json" file={null} onFile={(f) => void onFile(f)} dataTestId="automation-file" />
        {outcome && (
          <p role={outcome.ok ? 'status' : 'alert'} data-testid="automation-file-outcome">
            <Icon name={outcome.ok ? 'confirm' : 'warning'} /> {outcome.text} {outcome.ok && <Link to="/settings?tab=automation&section=proposals">{t('auto_file_see')}</Link>}
          </p>
        )}
        <p>{t('auto_file_format')}</p>
        <pre>
          <code>{EXAMPLE}</code>
        </pre>
      </section>
      <section>
        <h2>{t('auto_api_heading')}</h2>
        <p>
          {t('auto_api_text')}{' '}
          <a href={GUIDE} target="_blank" rel="noopener noreferrer">
            {t('auto_api_guide')}
          </a>
        </p>
      </section>
    </>
  );
}
