// Opens the starchart and remembers the page one came from, for the way back. Decision IDs: ADR-0080, ADR-0075.
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '@/shared/i18n';
import { Icon } from '@/shared/icon/Icon';
import { starchartPath, type StarchartOrigin } from './path';

interface Props {
  mappings?: readonly string[];
  documents?: readonly string[];
  /** Name of the page it is on. */
  from: string;
  testId?: string;
  children?: ReactNode;
}

export function StarchartLink({ mappings = [], documents, from, testId = 'starchart-link', children }: Props) {
  const { t } = useI18n();
  const { pathname, search } = useLocation();
  const origin: StarchartOrigin = { path: pathname + search, title: from };
  return (
    <Link className="button-link" to={starchartPath(mappings, documents)} state={{ origin }} data-testid={testId}>
      <Icon name="starchart" /> {children ?? t('starchart_open_selected')}
    </Link>
  );
}
