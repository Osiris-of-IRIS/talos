/**
 * What the user has been told already (ADR-0090). A row of its own in the `settings` store: it is no setting, and so not in the
 * settings file. Decision IDs: ADR-0090, ADR-0004.
 */
import { getDb } from './db';

export type NotificationTopic = 'release' | 'overdue' | 'review';

/** Those of `keys` nobody has been told yet, now marked as told. In one transaction, so of two open tabs only one gets a key. What
 * is not among `keys` any more is forgotten. */
export async function claimNotifications(topic: NotificationTopic, keys: readonly string[]): Promise<string[]> {
  const tx = (await getDb()).transaction('settings', 'readwrite');
  const row = (await tx.store.get('notified')) ?? { key: 'notified' as const };
  const told = new Set(Array.isArray(row[topic]) ? (row[topic] as string[]) : []);
  await Promise.all([tx.store.put({ ...row, key: 'notified', [topic]: [...keys] }), tx.done]);
  return keys.filter((k) => !told.has(k));
}
