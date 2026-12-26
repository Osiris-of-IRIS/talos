/** What the assets and information types say about the protection need, as it is stored now. Decision IDs: ADR-0110. */
import type { NeedFacts } from '@/models/needInSsp';
import { getDb } from './db';
import { ratingsByKey } from './processStore';

export async function getNeedFacts(): Promise<NeedFacts> {
  const db = await getDb();
  const [assets, ratings] = await Promise.all([db.getAll('assets'), db.getAll('informationRatings')]);
  return { assets: new Map(assets.map((a) => [a.assetId, a])), ratings: ratingsByKey(ratings) };
}
