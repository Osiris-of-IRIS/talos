/** The texts as the app shows them, with their references resolved (ADR-0083). */
import { resolveTexts } from '@/shared/locales';
import rawDe from '@/locales/de.json';
import rawEn from '@/locales/en.json';

export const de = resolveTexts(rawDe) as Record<keyof typeof rawDe, string>;
export const en = resolveTexts(rawEn) as Record<keyof typeof rawEn, string>;
