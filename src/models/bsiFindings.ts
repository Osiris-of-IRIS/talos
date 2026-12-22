/**
 * BSI rule findings (ADR-0061): which documents carry BSI properties, and how the output of the
 * overlay schema's interpreter becomes findings. Pure; loading and running is src/data/bsiRules.ts.
 *
 * BSI writes its explanation next to a rule as `x-message`. The interpreter reports every keyword that
 * failed, wrappers included, parents first, so its flat list is a tree: a finding is the innermost rule
 * with an `x-message`, and errors without one count only where no rule around them has one.
 * Messages are BSI's own text, shown untranslated (PO 2026-12-21).
 * Decision IDs: ADR-0061.
 */
import { pathFor, type IssuePathSegment } from './compliance';

/** What a finding is about; the UI filters and colours by it. */
export type BsiFindingKind = 'namespace' | 'property' | 'missing' | 'format';
export const BSI_FINDING_KINDS: BsiFindingKind[] = ['missing', 'namespace', 'property', 'format'];

export interface BsiFinding {
  /** JSON pointer into the imported file. */
  pointer: string;
  /** The pointer below the wrapper key, for display. */
  path: IssuePathSegment[];
  kind: BsiFindingKind;
  /** BSI's message (English), names and namespaces filled in. */
  message: string;
  /** The value found there, when it is a single value (shortened). */
  value?: string;
}

/** The result of one check, kept on the stored record (IndexedDB only, never exported). */
export interface BsiCheck {
  checkedAt: string;
  overlayVersion: string;
  overlaySource: 'live' | 'bundled';
  findings: BsiFinding[];
}

/** One error of the schema interpreter (`@cfworker/json-schema` output unit). */
export interface RuleError {
  keyword: string;
  keywordLocation: string;
  instanceLocation: string;
  error: string;
}

/** BSI's namespace for its own properties, as new content must write it. */
export const BSI_PROPERTY_NS = 'https://github.com/BSI-Bund/Stand-der-Technik-Bibliothek/tree/main/documentation/namespaces';

/** BSI's namespaces, current and former spellings, vocabularies included. */
const BSI_NAMESPACE =
  /^https?:\/\/(bsi\.bund\.de\/|github\.com\/(BSI-Bund\/Stand-der-Technik-Bibliothek|Stand-der-Technik\/Bibliothek)\/)/;

export function isBsiNamespace(ns: unknown): boolean {
  return typeof ns === 'string' && BSI_NAMESPACE.test(ns);
}

/** True when any `props` entry anywhere in the document has a BSI namespace. */
export function usesBsiProperties(doc: unknown): boolean {
  const stack: unknown[] = [doc];
  while (stack.length > 0) {
    const node = stack.pop();
    if (node === null || typeof node !== 'object') continue;
    const props = (node as { props?: unknown }).props;
    if (Array.isArray(props) && props.some((p) => isBsiNamespace((p as { ns?: unknown } | null)?.ns))) return true;
    for (const child of Object.values(node)) stack.push(child);
  }
  return false;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => v !== null && typeof v === 'object' && !Array.isArray(v);
const unescape = (s: string) => s.replace(/~1/g, '/').replace(/~0/g, '~');

/** `#/a/b%20c` (URI fragment) → `/a/b c` (JSON pointer). */
function toPointer(location: string): string {
  return decodeURIComponent(location.slice(1));
}

function valueAt(doc: unknown, pointer: string): unknown {
  let cur = doc;
  for (const s of pointer.split('/').slice(1).map(unescape)) cur = (cur as Json | undefined)?.[s];
  return cur;
}

/** The sub-schema a keyword location stands in, following every `$ref` on the way. */
function owningRule(schema: Json, keywordLocation: string): Json | undefined {
  let cur: unknown = schema;
  for (const s of toPointer(keywordLocation).split('/').slice(1, -1).map(unescape)) {
    if (s === '$ref' && isObject(cur) && typeof cur.$ref === 'string') cur = valueAt(schema, toPointer(cur.$ref));
    else cur = (cur as Json | undefined)?.[s];
  }
  return isObject(cur) ? cur : undefined;
}

interface Node {
  error: RuleError;
  children: Node[];
}

/** Whether `inner` was reported while evaluating the keyword of `outer`. */
function encloses(outer: RuleError, inner: RuleError): boolean {
  const i = inner.instanceLocation;
  const o = outer.instanceLocation;
  if (i !== o && !i.startsWith(`${o}/`)) return false;
  if (outer.keyword !== 'if') return inner.keywordLocation.startsWith(`${outer.keywordLocation}/`);
  const rule = outer.keywordLocation.slice(0, -'/if'.length);
  return inner.keywordLocation.startsWith(`${rule}/then/`) || inner.keywordLocation.startsWith(`${rule}/else/`);
}

function toTree(errors: readonly RuleError[]): Node[] {
  const roots: Node[] = [];
  const open: Node[] = [];
  for (const error of errors) {
    while (open.length > 0 && !encloses(open[open.length - 1]!.error, error)) open.pop();
    const node: Node = { error, children: [] };
    (open.length > 0 ? open[open.length - 1]!.children : roots).push(node);
    open.push(node);
  }
  return roots;
}

interface Hit {
  error: RuleError;
  message?: string;
}

function hits(node: Node, schema: Json): Hit[] {
  const inner = node.children.flatMap((c) => hits(c, schema));
  const own = owningRule(schema, node.error.keywordLocation)?.['x-message'];
  if (typeof own === 'string') {
    const explained = inner.filter((h) => h.message !== undefined);
    return explained.length > 0 ? explained : [{ error: node.error, message: own }];
  }
  // Without a message, "matches none of these" says more than one line per alternative.
  const alternatives = node.error.keyword === 'anyOf' || node.error.keyword === 'oneOf';
  if (inner.length === 0 || (alternatives && inner.every((h) => h.message === undefined))) return [{ error: node.error }];
  return inner;
}

const VERSIONED_OSCAL_NS = /^https?:\/\/csrc\.nist\.gov\/ns\/oscal\/.+/;

function kindOf(pointer: string, keyword: string, prop: Json | undefined): BsiFindingKind {
  if (prop) {
    if (pointer.endsWith('/ns')) return 'namespace';
    if (!/\/props\/\d+$/.test(pointer)) return 'property';
    return prop.ns === undefined || VERSIONED_OSCAL_NS.test(String(prop.ns)) ? 'namespace' : 'property';
  }
  return ['required', 'contains', 'minItems', 'minProperties'].includes(keyword) ? 'missing' : 'format';
}

const MAX_VALUE = 200;

/** The interpreter's errors for `doc` as findings: one per field and message, in document order of report. */
export function findingsFromErrors(errors: readonly RuleError[], schema: Json, doc: unknown): BsiFinding[] {
  const out = new Map<string, BsiFinding>();
  for (const { error, message } of toTree(errors).flatMap((n) => hits(n, schema))) {
    const pointer = toPointer(error.instanceLocation);
    const value = valueAt(doc, pointer);
    const propPointer = /^.*\/props\/\d+(?=\/|$)/.exec(pointer)?.[0];
    const found = propPointer === undefined ? undefined : valueAt(doc, propPointer);
    const prop = isObject(found) ? found : undefined;
    const text = (message ?? error.error).replace(/\{(ns|name)\}/g, (_, k: string) => String(prop?.[k] ?? ''));
    const scalar = value !== null && typeof value !== 'object' && value !== undefined ? String(value) : undefined;
    // Two missing fields of one rule, for example, are one finding.
    out.set(`${pointer} ${text}`, {
      pointer,
      path: pathFor(doc, pointer),
      kind: kindOf(pointer, error.keyword, prop),
      message: text,
      ...(scalar?.trim() ? { value: scalar.length > MAX_VALUE ? `${scalar.slice(0, MAX_VALUE)}…` : scalar } : {}),
    });
  }
  return [...out.values()];
}
