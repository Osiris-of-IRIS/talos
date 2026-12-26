// Loads an Excel file somebody filled in (ADR-0109): what changed becomes proposals, what does not fit is named with its row. What the file says
// is shown as plain text. Decision IDs: ADR-0109, ADR-0096.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { PersonField } from '@/features/shared/PersonField';
import { loadPeople } from '@/data/peopleStore';
import { FileField } from '@/shared/form/FileField';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { errorDetail } from '@/shared/messages';
import { proposeFromExcel, type LoadResult } from './load';

/** More rows than these are only counted. */
const SHOWN = 50;

function Result({ result: { changed, conflicts, repeated, emptied, problems } }: { result: LoadResult }) {
  const { t } = useI18n();
  const waiting = changed + conflicts + repeated > 0;
  return (
    <section data-testid="excel-result" role="status">
      {changed > 0 && (
        <p>
          <Icon name="confirm" /> {t(changed === 1 ? 'excel_changes_one' : 'excel_changes', { count: changed })}
        </p>
      )}
      {conflicts > 0 && (
        <p>
          <Icon name="warning" /> {t('excel_conflicts', { count: conflicts })}
        </p>
      )}
      {repeated > 0 && <p>{t('excel_repeated', { count: repeated })}</p>}
      {!waiting && <p>{t('excel_nothing')}</p>}
      {waiting && (
        <p>
          <Link to="/settings?tab=automation&section=proposals" className="button-link">
            {t('auto_file_see')}
          </Link>
        </p>
      )}
      {emptied > 0 && (
        <p>
          <Icon name="tip" /> {t('excel_emptied', { count: emptied })}
        </p>
      )}
      {problems.length > 0 && (
        <div data-testid="excel-problems">
          <h2>{t('excel_problems', { count: problems.length })}</h2>
          <ul>
            {problems.slice(0, SHOWN).map(({ row, control, reason }) => (
              <li key={row}>{t('excel_problem_row', { row, control: control || '—', reason: t(`excel_problem_${reason}`) })}</li>
            ))}
            {problems.length > SHOWN && <li>{t('excel_problems_more', { count: problems.length - SHOWN })}</li>}
          </ul>
        </div>
      )}
    </section>
  );
}

export function ExcelPage() {
  const { t } = useI18n();
  const [person, setPerson] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LoadResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => void loadPeople(), []);

  async function read() {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      setResult(await proposeFromExcel(new Uint8Array(await file!.arrayBuffer()), { name: file!.name, person }));
      setFile(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main data-testid="excel-page">
      <p>
        <Link to="/ssps">← {t('landing_feature_ssps')}</Link>
      </p>
      <h1>
        <Icon name="upload" /> {t('excel_page_heading')}
      </h1>
      <p>{t('excel_page_intro')}</p>
      <PersonField label={t('excel_person')} hint={t('excel_person_hint')} optional value={person} onChange={setPerson} testId="excel-person" />
      <FileField label={t('excel_file')} accept=".xlsx" file={file} onFile={setFile} disabled={busy} dataTestId="excel-file" />
      <button type="button" data-testid="excel-load" disabled={!file || busy} onClick={() => void read()}>
        {t('excel_read')}
      </button>
      {error !== null && (
        <p role="alert" data-testid="excel-error">
          <Icon name="warning" /> {t('excel_failed', { error: errorDetail(t, error) })}
        </p>
      )}
      {result && <Result result={result} />}
    </main>
  );
}
