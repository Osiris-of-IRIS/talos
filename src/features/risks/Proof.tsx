// The link to a signed decision. Decision IDs: ADR-0103, ADR-0114.
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';

/** Only a web address becomes a link: it can come from a document somebody else wrote. */
export function Proof({ href }: { href: string }) {
  const { t } = useI18n();
  if (!href) return <><Icon name="warning" /> {t('risks_no_proof')}</>;
  return /^https?:\/\//i.test(href) ? <a href={href} target="_blank" rel="noopener noreferrer">{t('risks_proof')}</a> : <>{t('risks_proof')}: {href}</>;
}
