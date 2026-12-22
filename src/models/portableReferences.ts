/**
 * Portable references (ADR-0054 §3–§4; PO Q2/Q4 2026-12-14). Pure functions over the app model.
 *
 * TALOS has always written a reference to another workspace document as a back-matter resource
 * whose document-id is the target's *record uuid* — meaningful only inside one TALOS workspace.
 *  - `makeReferencesPortable` (export time only; stored documents are unchanged): such an id is
 *    replaced by the target's own `metadata.document-ids`, and a link is added when the resource
 *    has none (BSI raw URL for library documents, the export file name for TALOS-made ones).
 *  - `bindReference` (after the user resolved a reference by hand): the chosen target's
 *    document-ids are added to the resource the reference names, keeping its links; a reference
 *    without a resource gets one, and a link it named becomes the resource's rlink.
 *    The chosen record itself is remembered as a TALOS prop, dropped again on export (ADR-0064 §4).
 *  - `bindExternalUrl`: a URL that could not be loaded is recorded as the resource's rlink.
 */
import type { BackMatter, DocumentId, Resource, Rlink } from './oscalBase';
import { documentIdKey } from './artifactIdentity';
import { TALOS_PROP, getTalosProp, withTalosProp, withoutTalosProp } from './talosProps';

/** How a workspace document is named outside TALOS. */
export interface PortableTarget {
  documentIds: DocumentId[];
  rlink?: Rlink;
}

/** What a reference is bound to after the user resolved it. */
export interface BindTarget {
  documentIds: DocumentId[];
  /** The chosen workspace record: settles what shared document-ids leave open (ADR-0064 §4). */
  recordUuid?: string;
  title: string;
  /** OSCAL media-type of the target, written on a link the reference named. */
  mediaType?: string;
}

type WithBackMatter = { backMatter?: BackMatter };

const ABSOLUTE_URI = /^[A-Za-z][A-Za-z0-9+.-]*:\S+$/;

function newUuid(): string {
  return crypto.randomUUID();
}

function addDocumentIds(resource: Resource, ids: DocumentId[]): void {
  const have = new Set((resource.documentIds ?? []).map(documentIdKey));
  const add = ids.filter((d) => !have.has(documentIdKey(d)));
  if (add.length > 0) resource.documentIds = [...(resource.documentIds ?? []), ...add];
}

/** Remember the chosen record on the resource (replacing an earlier choice). */
function rememberChoice(resource: Resource, target: BindTarget): void {
  if (target.recordUuid) resource.props = withTalosProp(resource.props, TALOS_PROP.resolvedRecord, target.recordUuid);
}

/** `resource` without the remembered choice, which means nothing outside the workspace. */
function withoutChoice(resource: Resource): Resource {
  if (!getTalosProp(resource.props, TALOS_PROP.resolvedRecord)) return resource;
  const { props, ...rest } = resource;
  const kept = withoutTalosProp(props, TALOS_PROP.resolvedRecord);
  return kept.length > 0 ? { ...rest, props: kept } : rest;
}

/** Copy of `artifact` with TALOS-internal references made portable; `artifact` itself when nothing applies. */
export function makeReferencesPortable<A extends object>(artifact: A, targets: ReadonlyMap<string, PortableTarget>): A {
  const resources = (artifact as WithBackMatter).backMatter?.resources;
  if (!resources?.length) return artifact;
  let changed = false;
  const next = resources.map((stored) => {
    const r = withoutChoice(stored);
    if (r !== stored) changed = true;
    // Only a scheme-less id that names a workspace document is TALOS's internal form; anything with
    // a scheme is already a real document-id.
    const internal = (r.documentIds ?? []).filter((d) => !d.scheme?.trim() && targets.has(d.identifier.trim().toLowerCase()));
    if (internal.length === 0) return r;
    changed = true;
    const keep = (r.documentIds ?? []).filter((d) => !internal.includes(d));
    const out: Resource = { ...r, documentIds: keep };
    for (const d of internal) {
      const t = targets.get(d.identifier.trim().toLowerCase())!;
      addDocumentIds(out, t.documentIds.length > 0 ? t.documentIds : [d]);
      if (!(out.rlinks?.length) && t.rlink) out.rlinks = [t.rlink];
    }
    return out;
  });
  if (!changed) return artifact;
  const bm = (artifact as WithBackMatter).backMatter!;
  return { ...artifact, backMatter: { ...bm, resources: next } } as A;
}

function ensureResources(artifact: WithBackMatter): Resource[] {
  if (!artifact.backMatter) artifact.backMatter = {};
  if (!artifact.backMatter.resources) artifact.backMatter.resources = [];
  return artifact.backMatter.resources;
}

/**
 * Bind the reference `href` in `artifact` to `target` (mutates `artifact`); returns the href the
 * referencing field should hold (`#<resource uuid>`).
 */
export function bindReference(artifact: WithBackMatter, href: string, target: BindTarget): string {
  const h = href.trim();
  const named = h.startsWith('#') ? artifact.backMatter?.resources?.find((r) => r.uuid === h.slice(1)) : undefined;
  if (named) {
    addDocumentIds(named, target.documentIds);
    rememberChoice(named, target);
    return h;
  }
  // No resource: a direct uuid, a path or a URL. Keep a link as the new resource's rlink.
  const resource: Resource = { uuid: newUuid(), title: target.title, documentIds: [...target.documentIds] };
  rememberChoice(resource, target);
  if (h && !h.startsWith('#')) {
    resource.rlinks = [{ href: h, ...(target.mediaType ? { mediaType: target.mediaType } : {}) }];
  }
  ensureResources(artifact).push(resource);
  return `#${resource.uuid}`;
}

/** Record `url` as the link of the reference `href` (mutates `artifact`); returns the href to hold. */
export function bindExternalUrl(artifact: WithBackMatter, href: string, url: string, title?: string): string {
  const h = href.trim();
  const named = h.startsWith('#') ? artifact.backMatter?.resources?.find((r) => r.uuid === h.slice(1)) : undefined;
  if (named) {
    if (!(named.rlinks ?? []).some((l) => l.href === url)) named.rlinks = [...(named.rlinks ?? []), { href: url }];
    return h;
  }
  const resource: Resource = { uuid: newUuid(), ...(title ? { title } : {}), rlinks: [{ href: url }] };
  ensureResources(artifact).push(resource);
  return `#${resource.uuid}`;
}

/** True when `href` is an absolute URI (exported for callers deciding where to bind). */
export function isAbsoluteUri(href: string): boolean {
  return ABSOLUTE_URI.test(href.trim());
}
