// A question of the FAQ, asked where it comes up (ADR-0093). Few, or nobody reads them: only where people hesitate or something can go
// wrong. The question is a common text, so that a page need not load the FAQ for it. Decision IDs: ADR-0093.
import { Link } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import type { FaqHintId } from './hints';

/** `newTab`: where leaving the page would lose what the user typed. */
export function FaqHint({ about, newTab = false }: { about: FaqHintId; newTab?: boolean }) {
  const { t } = useI18n();
  return (
    <Link to={`/faq?question=${about}`} className="faq-hint" data-testid={`faq-hint-${about}`} {...(newTab ? { target: '_blank', rel: 'noopener' } : {})}>
      <Icon name="help" /> {t(`faq_hint_${about}`)}
    </Link>
  );
}
