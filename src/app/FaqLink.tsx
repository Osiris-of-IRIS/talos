// The way to the FAQ from every page, beside the settings (ADR-0093): help is no step of the workflow, so it is not in the sidebar.
import { NavLink } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

export function FaqLink() {
  const { t } = useI18n();
  return (
    <NavLink to="/faq" className="theme-toggle" aria-label={t('faq_title')} title={t('faq_title')} data-testid="faq-link">
      <Icon name="help" />
    </NavLink>
  );
}
