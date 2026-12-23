// "Continue where you left off" (ADR-0081 §3). Decision IDs: ADR-0081.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { workspaceDocuments } from '@/data/workspaceDocuments';
import { documentPath } from '@/features/shared/documentPath';
import { OSCAL_WRAPPER_KEYS, type OscalArtifact, type OscalArtifactType } from '@/models/oscalBase';
import { useI18n } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { recentDocuments } from './recentDocuments';

/** "today", "yesterday", "3 days ago", then the date. */
function dayOf(timestamp: string, language: string): string {
  const midnight = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const then = new Date(timestamp);
  const days = Math.round((midnight(then) - midnight(new Date())) / 86_400_000);
  return days > -7 ? new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(days, 'day') : then.toLocaleDateString(language);
}

export function RecentDocuments({ refreshKey }: { refreshKey: number }) {
  const { t, language } = useI18n();
  const [recent, setRecent] = useState<ReturnType<typeof recentDocuments> | null>(null);
  useEffect(() => {
    let active = true;
    workspaceDocuments(Object.keys(OSCAL_WRAPPER_KEYS) as OscalArtifactType[])
      .then((records) => active && setRecent(recentDocuments(records)))
      .catch((error: unknown) => logger.error('Recent documents could not be loaded', ['ADR-0081'], { error: String(error) }));
    return () => {
      active = false;
    };
  }, [refreshKey]);
  if (!recent || recent.documents.length === 0) return null;
  return (
    <section className="home-card home-recent" aria-labelledby="home-recent-title">
      <h2 id="home-recent-title">{t(recent.edited ? 'home_recent_edited' : 'home_recent_added')}</h2>
      <ul>
        {recent.documents.map(({ uuid, type, updatedAt, artifact }) => (
          <li key={uuid} data-testid="home-recent-item" data-type={type}>
            <Link to={documentPath(type, uuid)}>{(artifact as OscalArtifact).metadata.title}</Link>
            <small>
              {t(`document_type_${type}`)} · <time dateTime={updatedAt}>{dayOf(updatedAt, language)}</time>
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}
