// What a run of the bootstrap assistant made, and what to check: a dialog, as the page is long (ADR-0106 §6). Decision IDs: ADR-0106, ADR-0053, ADR-0087, ADR-0102, ADR-0108.
import { Link } from 'react-router-dom';
import type { UncoveredCategory } from '@/data/targetObjectHierarchy';
import type { AppMessage } from '@/models/appMessage';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { messageText } from '@/shared/messages';
import { Modal } from '@/shared/Modal';
import type { ApplyResult } from './applyPlans';
import { UncoveredCategories } from './UncoveredCategories';
import { useCategoryDecisions } from './useCategoryDecisions';
import './bootstrapResult.css';

export interface BootstrapRun {
  result: ApplyResult;
  warnings: readonly AppMessage[];
  uncovered: readonly UncoveredCategory[];
  /** Ids of the categories that have an asset. */
  covered: readonly string[];
}

export function BootstrapResult({ run: { result, warnings, uncovered, covered }, open, onClose }: { run: BootstrapRun; open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  // Here and not within the dialog: what was typed stays when it is closed and opened again.
  const decisions = useCategoryDecisions(uncovered, covered);
  const { created, updated, profilesCreated, profilesUpdated, groupsCreated, keptControls, keptResponsibilities } = result;
  const texts = [...new Set(warnings.map((w) => messageText(t, w)))];
  const said = [
    t('bootstrap_result_summary', { created: String(created), updated: String(updated) }),
    profilesCreated + profilesUpdated > 0 && t('bootstrap_result_profiles', { created: String(profilesCreated), updated: String(profilesUpdated) }),
    groupsCreated > 0 && t('bootstrap_result_groups', { count: String(groupsCreated) }),
    keptControls > 0 && t('bootstrap_result_kept', { count: String(keptControls) }),
    keptResponsibilities > 0 && t(keptResponsibilities === 1 ? 'bootstrap_result_resp_kept_one' : 'bootstrap_result_resp_kept', { count: keptResponsibilities }),
  ];
  return (
    <Modal open={open} onClose={onClose} title={t('bootstrap_result_heading')}>
      <p data-testid="bootstrap-result">
        <Icon name={created + updated > 0 ? 'confirm' : 'warning'} /> {said.filter(Boolean).join(' ')}
      </p>
      {texts.length > 0 && (
        <div data-testid="bootstrap-warnings">
          <strong>{t('bootstrap_warnings_heading', { count: texts.length })}</strong>
          <ul className="icon-list">
            {texts.map((text) => (
              <li key={text}>
                <Icon name="warning" /> {text}
              </li>
            ))}
          </ul>
        </div>
      )}
      <UncoveredCategories state={decisions} />
      <div className="button-row bootstrap-result-actions">
        <Link to="/ssps" className="button-link">
          {t('bootstrap_result_view_link')}
        </Link>
        <button type="button" onClick={onClose} data-testid="bootstrap-result-close">
          {t('common_close')}
        </button>
      </div>
    </Modal>
  );
}
