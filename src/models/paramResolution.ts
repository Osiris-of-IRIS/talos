/**
 * Parameter resolution and statement HTML (ADR-0051). Pure, language-free (labels come from the
 * caller). Builds on the XSS-safe Markdown renderer (ADR-0009): params are swapped for private-use
 * placeholders before rendering and replaced by escaped spans afterwards, so markup around an
 * insert survives and no value can inject HTML.
 *
 * Cost: linear in prose length × nesting (choices recurse at most MAX_DEPTH levels).
 * Decision IDs: ADR-0051, ADR-0016, ADR-0009, ADR-0050.
 */
import { escapeHtml, renderInlineMarkdown, renderMultilineMarkdown } from '@/shared/oscalMarkdown';
import type { Control, Parameter, Part } from './control';

/** Where a shown value came from: an SSP by-component, the referencing requirement, or the
 * control's own param (catalog value or, after ADR-0050, the profile's). */
export type ParamValueSource = 'by-component' | 'requirement' | 'control';

export interface ParamLayer {
  source: Exclude<ParamValueSource, 'control'>;
  setParameters?: { paramId: string; values?: string[] }[];
}

export interface ParamContext {
  params: Map<string, Parameter>;
  /** Highest precedence first (by-component before requirement). */
  layers: ParamLayer[];
}

export type ProseNode =
  { type: 'text'; text: string } | { type: 'param'; resolution: ParamResolution };

export type ParamResolution =
  | { kind: 'value'; paramId: string; values: string[]; source: ParamValueSource }
  | { kind: 'choice'; paramId: string; howMany: 'one' | 'one-or-more'; choices: ProseNode[][] }
  | { kind: 'placeholder'; paramId: string; label: string; known: boolean };

export interface ParamLabels {
  oneOf: string;
  oneOrMoreOf: string;
  constraints: string;
  guidelines: string;
  usage: string;
}

/** Nested choices deeper than this render the param id (ADR-0051 §2). */
export const MAX_DEPTH = 5;

const INSERT_RE = /\{\{\s*insert:\s*param\s*,\s*([^}\s]+)\s*\}\}/g;

export function contextForControl(control: Control, layers: ParamLayer[] = []): ParamContext {
  return { params: new Map((control.params ?? []).map((p) => [p.id, p])), layers };
}

function parseInternal(
  prose: string,
  ctx: ParamContext,
  depth: number,
  visiting: Set<string>,
): ProseNode[] {
  const nodes: ProseNode[] = [];
  let last = 0;
  for (const m of prose.matchAll(INSERT_RE)) {
    const start = m.index ?? 0;
    if (start > last) nodes.push({ type: 'text', text: prose.slice(last, start) });
    nodes.push({ type: 'param', resolution: resolveInternal(m[1]!, ctx, depth, visiting) });
    last = start + m[0].length;
  }
  if (last < prose.length) nodes.push({ type: 'text', text: prose.slice(last) });
  return nodes;
}

function resolveInternal(
  paramId: string,
  ctx: ParamContext,
  depth: number,
  visiting: Set<string>,
): ParamResolution {
  for (const layer of ctx.layers) {
    const values = layer.setParameters?.find((sp) => sp.paramId === paramId)?.values;
    if (values?.length) return { kind: 'value', paramId, values, source: layer.source };
  }
  const param = ctx.params.get(paramId);
  if (!param) return { kind: 'placeholder', paramId, label: paramId, known: false };
  if (param.values?.length)
    return { kind: 'value', paramId, values: param.values, source: 'control' };
  const choice = param.select?.choice ?? [];
  if (choice.length) {
    if (depth >= MAX_DEPTH || visiting.has(paramId))
      return { kind: 'placeholder', paramId, label: paramId, known: true };
    const inner = new Set(visiting).add(paramId);
    return {
      kind: 'choice',
      paramId,
      howMany: param.select?.howMany ?? 'one',
      choices: choice.map((c) => parseInternal(c, ctx, depth + 1, inner)),
    };
  }
  return { kind: 'placeholder', paramId, label: param.label ?? paramId, known: true };
}

/** Resolve one inserted param (ADR-0051 §1/§2). */
export function resolveParam(paramId: string, ctx: ParamContext): ParamResolution {
  return resolveInternal(paramId, ctx, 0, new Set());
}

/** Split prose into text and resolved params. */
export function parseProse(prose: string, ctx: ParamContext): ProseNode[] {
  return parseInternal(prose, ctx, 0, new Set());
}

function nodesPlain(nodes: ProseNode[], labels: ParamLabels): string {
  return nodes
    .map((n) => (n.type === 'text' ? n.text : paramPlainText(n.resolution, labels)))
    .join('');
}

/** Plain-text form of a resolved param (truncated statements, tooltips, search). */
export function paramPlainText(r: ParamResolution, labels: ParamLabels): string {
  if (r.kind === 'value') return r.values.join(', ');
  if (r.kind === 'choice') {
    const prefix = r.howMany === 'one-or-more' ? labels.oneOrMoreOf : labels.oneOf;
    return `${prefix}: ${r.choices.map((c) => nodesPlain(c, labels)).join(' | ')}`;
  }
  return r.label;
}

/** Plain text of prose with its params resolved (e.g. a choice shown as a dropdown option). */
export function prosePlainText(prose: string, ctx: ParamContext, labels: ParamLabels): string {
  return nodesPlain(parseProse(prose, ctx), labels);
}

/** Tooltip text of a param: label, usage, choices, constraints (with tests) and guidelines. */
export function paramTooltipText(param: Parameter | undefined, labels: ParamLabels): string {
  if (!param) return '';
  const lines: string[] = [param.label ? `${param.label} (${param.id})` : param.id];
  if (param.usage) lines.push(`${labels.usage}: ${param.usage}`);
  if (param.select?.choice?.length) {
    const prefix = param.select.howMany === 'one-or-more' ? labels.oneOrMoreOf : labels.oneOf;
    lines.push(`${prefix}: ${param.select.choice.join(' | ')}`);
  }
  for (const c of param.constraints ?? []) {
    const tests = (c.tests ?? []).map((t) => t.expression).join('; ');
    lines.push(`${labels.constraints}: ${[c.description, tests].filter(Boolean).join(' — ')}`);
  }
  for (const g of param.guidelines ?? []) lines.push(`${labels.guidelines}: ${g.prose}`);
  return lines.join('\n');
}

// ---------------------------------------------------------------- HTML

const TOKEN = (n: number) => `${n}`;
const TOKEN_RE = /(\d+)/g;

function paramHtml(r: ParamResolution, ctx: ParamContext, labels: ParamLabels): string {
  const attrs = [
    'class="control-param"',
    'data-testid="control-param"',
    `data-param-id="${escapeHtml(r.paramId)}"`,
    `data-param-state="${r.kind}"`,
  ];
  if (r.kind === 'value') attrs.push(`data-param-source="${r.source}"`);
  const tip = paramTooltipText(ctx.params.get(r.paramId), labels);
  if (tip) attrs.push(`title="${escapeHtml(tip)}"`);
  let inner: string;
  if (r.kind === 'value') inner = escapeHtml(r.values.join(', '));
  else if (r.kind === 'choice') {
    const prefix = escapeHtml(r.howMany === 'one-or-more' ? labels.oneOrMoreOf : labels.oneOf);
    inner = `${prefix}: ${r.choices.map((c) => nodesHtml(c, ctx, labels, false)).join(' | ')}`;
  } else inner = `&lt; ${renderInlineMarkdown(r.label)} &gt;`;
  return `<span ${attrs.join(' ')}>${inner}</span>`;
}

function nodesHtml(
  nodes: ProseNode[],
  ctx: ParamContext,
  labels: ParamLabels,
  multiline: boolean,
): string {
  const params: string[] = [];
  const withTokens = nodes
    .map((n) => {
      if (n.type === 'text') return n.text;
      params.push(paramHtml(n.resolution, ctx, labels));
      return TOKEN(params.length - 1);
    })
    .join('');
  const html = multiline ? renderMultilineMarkdown(withTokens) : renderInlineMarkdown(withTokens);
  return html.replace(TOKEN_RE, (_, i: string) => params[Number(i)] ?? '');
}

/** Prose with params resolved, as safe HTML (ADR-0051 §4). Multiline by default. */
export function renderProseHtml(
  prose: string,
  ctx: ParamContext,
  labels: ParamLabels,
  multiline = true,
): string {
  return nodesHtml(parseProse(prose, ctx), ctx, labels, multiline);
}

// ---------------------------------------------------------------- statement tree

export interface StatementNode {
  id?: string;
  /** The item's `label` prop, else its id (none on the statement itself). */
  label?: string;
  proseHtml: string;
  children: StatementNode[];
}

function labelOf(part: Part): string | undefined {
  return part.props?.find((p) => p.name === 'label')?.value ?? part.id;
}

function toNode(part: Part, ctx: ParamContext, labels: ParamLabels, top: boolean): StatementNode {
  return {
    id: part.id,
    label: top ? undefined : labelOf(part),
    proseHtml: part.prose ? renderProseHtml(part.prose, ctx, labels) : '',
    children: (part.parts ?? []).map((p) => toNode(p, ctx, labels, false)),
  };
}

/** Every `statement` part of the control with its nested items (ADR-0051 §4). */
export function buildStatementTree(
  control: Control,
  layers: ParamLayer[],
  labels: ParamLabels,
): StatementNode[] {
  const ctx = contextForControl(control, layers);
  return (control.parts ?? [])
    .filter((p) => p.name === 'statement')
    .map((p) => toNode(p, ctx, labels, true));
}
