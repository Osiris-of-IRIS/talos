/** The rules of plain German (ADR-0085), for every file with texts. */
export const MAX_WORDS = 20;
/** A placeholder and an OSCAL name count as one word each; signs between spaces are none. */
export const sentences = (text: string) => text.split(/(?<=[.!?…])[“”)]*\s+/u);
export const wordCount = (sentence: string) =>
  sentence.replace(/\{[^}]*\}|`[^`]*`/g, 'x').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

/** The name of BSI's kind of catalog. */
const PROPER_NAMES = /Anwenderkatalog\w*/g;
export const MASCULINE = /(?<!\p{L})(Benutzer|Nutzer|Anwender|Ersteller|Herausgeber|Prüfer|Auditor|Betreiber|Bearbeiter|Besitzer|Administrator|Autor|Mitarbeiter)(s|n|en|innen)?(?!\p{L})|(?<!\p{L})Ersteller-/u;
export const SIGNS = /\p{L}(\*|\/-?|_|I)in(nen)?(?!\p{L})/u;
export const OFFICE_GERMAN = /(?<!\p{L})(mittels|bezüglich|gemäß|hinsichtlich|erfolgt|erfolgen|durchgeführt|vorgenommen|selbige|obig|untenstehend|ggf|bzw|falls vorhanden|verpflichtend)\p{L}*/iu;

export const DU = /(?<!\p{L})(du|dir|dich|dein\p{L}*|euch|euer)(?!\p{L})/iu;
type Texts = Record<string, string>;

export const breaking = (texts: Texts, rule: RegExp) => Object.entries(texts).filter(([, text]) => rule.test(text.replace(PROPER_NAMES, '')));
export const longSentences = (texts: Texts) =>
  Object.entries(texts).flatMap(([k, text]) => sentences(text).filter((s) => wordCount(s) > MAX_WORDS).map((s) => `${k} (${wordCount(s)}): ${s}`));

export const germanProblems = (texts: Texts) => [...longSentences(texts), ...[MASCULINE, SIGNS, OFFICE_GERMAN, DU].flatMap((rule) => breaking(texts, rule).map(([k, text]) => `${k}: ${rule.exec(text)?.[0]}`))];
