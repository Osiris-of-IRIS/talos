/** What a message of the data layer says (ADR-0095), for tests that ask for its content. */
import { messageText, type Translate } from '@/shared/messages';
import type { AppMessage } from '@/models/appMessage';
import { de, en } from './resolvedTexts';

export const translator =
  (catalog: Record<string, string>): Translate =>
  (key, params) =>
    (catalog[key] ?? key).replace(/\{(\w+)\}/g, (m, k: string) => (params && k in params ? String(params[k]) : m));
export const tEn = translator(en);
export const tDe = translator(de);
export const inEnglish = (message: AppMessage) => messageText(tEn, message);
