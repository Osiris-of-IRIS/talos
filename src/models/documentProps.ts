/**
 * A document's language and keywords (ADR-0045; PO decisions 2026-12-12).
 *
 * OSCAL 1.2.3 metadata has no field for either, so BSI writes them as metadata props (`language`,
 * e.g. `de`, and `keywords`) in its own namespaces. TALOS **reads them in any namespace** and
 * **writes them in the TALOS namespace** — in its editor and in every export document. This is a
 * deliberate exception to ADR-0044's strict reading of TALOS props: these two names are shared with
 * BSI on purpose. They are kept out of `TALOS_PROP` because "language"/"keywords" are common words
 * elsewhere in the code (TEST-NS-01's source guard would flag them).
 *
 * The library index generator (`tools/libraryLayout.mjs`, plain Node) has its own copy of the
 * reading rule; TEST-LIB-08 pins the two together.
 */
import type { Prop } from './oscalBase';
import { TALOS_NS } from './talosProps';

export const DOCUMENT_PROP = { language: 'language', keywords: 'keywords' } as const;
type DocumentPropName = (typeof DOCUMENT_PROP)[keyof typeof DOCUMENT_PROP];

/** BSI wrote `Keywords` earlier (ADR-0065 §2); no other name is known in two spellings. */
const isNamed = (name: DocumentPropName) => (p: Prop) =>
  p.name === name || (name === DOCUMENT_PROP.keywords && p.name === 'Keywords');

/** The document language: TALOS's own prop first, else the first non-blank one in any namespace. */
export function getDocumentLanguage(props: readonly Prop[] | undefined): string | undefined {
  const all = (props ?? []).filter((p) => isNamed(DOCUMENT_PROP.language)(p) && p.value.trim() !== '');
  return (all.find((p) => p.ns === TALOS_NS) ?? all[0])?.value.trim();
}

/** Split, trim, drop empties and case-insensitive duplicates (first spelling wins). */
function cleanKeywords(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values.flatMap((v) => v.split(','))) {
    const k = raw.trim();
    if (!k || seen.has(k.toLowerCase())) continue;
    seen.add(k.toLowerCase());
    out.push(k);
  }
  return out;
}

/** Every keyword of every `keywords` prop, any namespace, comma-separated values split (PO Q2). */
export function getDocumentKeywords(props: readonly Prop[] | undefined): string[] {
  return cleanKeywords((props ?? []).filter(isNamed(DOCUMENT_PROP.keywords)).map((p) => p.value));
}

/** BCP 47 primary subtag, lower-case (`de-DE` → `de`; PO Q3). */
export function primaryLanguage(tag: string): string {
  return tag.trim().split(/[-_]/)[0]!.toLowerCase();
}

/** True when the document has a language and its primary subtag differs from the UI language. */
export function languageDiffers(documentLanguage: string | undefined, uiLanguage: string): boolean {
  return !!documentLanguage && primaryLanguage(documentLanguage) !== primaryLanguage(uiLanguage);
}

/** `props` with every `language` prop (any ns) replaced by one TALOS-ns prop; blank removes it. */
export function withDocumentLanguage(props: readonly Prop[] | undefined, language: string): Prop[] {
  const rest = (props ?? []).filter((p) => !isNamed(DOCUMENT_PROP.language)(p));
  const value = language.trim();
  return value ? [...rest, { name: DOCUMENT_PROP.language, value, ns: TALOS_NS }] : rest;
}

/** `props` with every `keywords` prop (any ns) replaced by one TALOS-ns prop per keyword (PO Q2). */
export function withDocumentKeywords(props: readonly Prop[] | undefined, keywords: readonly string[]): Prop[] {
  const rest = (props ?? []).filter((p) => !isNamed(DOCUMENT_PROP.keywords)(p));
  return [...rest, ...cleanKeywords(keywords).map((value) => ({ name: DOCUMENT_PROP.keywords, value, ns: TALOS_NS }))];
}

/**
 * The export form (PO Q1): same values, in the TALOS namespace, foreign copies dropped; every other
 * prop untouched and in place. Returns `props` itself when there is nothing to change.
 */
export function normalizeDocumentProps(props: readonly Prop[]): readonly Prop[] {
  const language = getDocumentLanguage(props);
  const keywords = getDocumentKeywords(props);
  const next = withDocumentKeywords(withDocumentLanguage(props, language ?? ''), keywords);
  const same =
    next.length === props.length && next.every((p, i) => p.name === props[i]!.name && p.value === props[i]!.value && p.ns === props[i]!.ns);
  return same ? props : next;
}
