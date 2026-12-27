/**
 * Looks for news while TALOS is open (ADR-0090): at the start, when the tab comes to the front, and every hour. TALOS has no
 * server, so nothing can be told while it is closed. Loaded only when a notification is switched on.
 * Decision IDs: ADR-0090, ADR-0059, ADR-0060, ADR-0114.
 */
import { ArtifactRepository } from '@/data/artifactRepository';
import { setAvailableRelease } from '@/data/availableRelease';
import { claimNotifications } from '@/data/notificationLog';
import { overdueItems } from '@/data/poamRows';
import { loadProcessData } from '@/data/processStore';
import { endedContentApprovals, riskHome } from '@/data/riskHome';
import { endedApprovals } from '@/data/riskRegister';
import { checkRelease } from '@/data/releaseCheck';
import type { PlanOfActionAndMilestones } from '@/models/poam';
import type { SystemSecurityPlan } from '@/models/ssp';
import type { NotificationSettings } from '@/models/userSettings';
import type { TranslateParams } from '@/shared/i18n';
import { logger } from '@/shared/logger';
import { mayNotify, notify } from './browserNotification';

type T = (key: string, params?: TranslateParams) => string;
const HOUR = 60 * 60 * 1000;

async function tellRelease(t: T): Promise<void> {
  const version = await checkRelease(__APP_VERSION__);
  if (!version) return;
  setAvailableRelease(version);
  if ((await claimNotifications('release', [version])).length > 0) notify('release', t('notify_release_title', { version }), t('notify_release_body'));
}

/** Approvals of the management that have ended, or were given for something that has changed since (ADR-0114 §6). */
async function tellReviews(t: T, today: string): Promise<void> {
  const [poams, ssps, { processes }] = await Promise.all([
    ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones').getAll(),
    ArtifactRepository.forType<SystemSecurityPlan>('systemSecurityPlan').getAll(),
    loadProcessData(),
  ]);
  const due = [...poams.flatMap((p) => endedApprovals(p.artifact, today).map((r) => `${p.uuid}|${r.key}|${r.until}`)), ...endedContentApprovals(riskHome(ssps)?.artifact, processes, today)];
  const news = await claimNotifications('review', due);
  if (news.length > 0) notify('review', t('notify_review_title', { count: news.length }), t('notify_overdue_body'), '/risks');
}

async function tellOverdue(t: T, today: string): Promise<void> {
  const records = await ArtifactRepository.forType<PlanOfActionAndMilestones>('planOfActionAndMilestones').getAll();
  // A new deadline is a new key: when it passes, too, that is news.
  const overdue = records.flatMap((r) => overdueItems(r.artifact, today).map((o) => ({ poam: r.uuid, key: `${r.uuid}|${o.key}|${o.due}` })));
  const news = new Set(await claimNotifications('overdue', overdue.map((o) => o.key)));
  if (news.size === 0) return;
  const poams = new Set(overdue.filter((o) => news.has(o.key)).map((o) => o.poam));
  // Titles of items say what is weak, and this may show on a locked screen: only the number.
  notify('overdue', t('notify_overdue_title', { count: news.size }), t('notify_overdue_body'), poams.size === 1 ? `/poams/${[...poams][0]}` : '/poams');
}

export async function checkNow(settings: NotificationSettings, t: T, today = new Date().toISOString().slice(0, 10)): Promise<void> {
  // Without permission nothing is marked as told.
  if (!mayNotify()) return;
  const jobs = [settings.appUpdates && tellRelease(t), settings.overdue && tellOverdue(t, today), settings.overdue && tellReviews(t, today)];
  for (const r of await Promise.allSettled(jobs)) {
    if (r.status === 'rejected') logger.error('Looking for news failed', ['ADR-0090'], { error: String(r.reason) });
  }
}

/** Returns what stops it. */
export function startWatch(settings: NotificationSettings, t: T): () => void {
  const look = () => void checkNow(settings, t);
  const onVisible = () => document.visibilityState === 'visible' && look();
  look();
  const timer = setInterval(look, HOUR);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
