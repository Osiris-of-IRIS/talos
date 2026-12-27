/**
 * No text of the app outside the language files (ADR-0012, ADR-0095): no words in JSX or in a toast, and no error shown as it
 * is. Reads the source as TypeScript does. Decision IDs: ADR-0001, ADR-0012, ADR-0095. Covers TEST-MSG-02.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { sourceFiles } from '../sourceFiles';

/** Names, signs and values of OSCAL that are the same in every language. */
const SAME_EVERYWHERE = new Set(['OSCAL:', 'nodejs.org', 'Ollama', 'uuid', 'UUID', 'https://', 'TALOS', 'ending']);
const SPOKEN = new Set(['title', 'aria-label', 'placeholder', 'alt', 'label', 'hint', 'ariaLabel', 'spoken']);
const SAYS = /^(showToast|setError|setStatus|setProblem|confirm|globalThis\.confirm|window\.confirm|alert)$/;
/** Errors that go to a program or the log, and the one place that words them. */
const RAW_ERRORS = ['src/features/automation/chat/conversation.ts', 'src/features/automation/companion.ts', 'src/app/globalErrorLogging.ts', 'src/shared/messages.ts'];
const isWords = (text: string) => /\p{L}{3}/u.test(text) && !SAME_EVERYWHERE.has(text.trim());

/** The strings an expression can turn into on the page: through ?:, && and ||. */
function literals(node: ts.Node): ts.Node[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return isWords(node.text) ? [node] : [];
  if (ts.isTemplateExpression(node)) return [node.head, ...node.templateSpans.map((s) => s.literal)].some((part) => isWords(part.text)) ? [node] : [];
  if (ts.isParenthesizedExpression(node)) return literals(node.expression);
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node)) return [...(node.operatorToken.kind === ts.SyntaxKind.PlusToken ? literals(node.left) : []), ...literals(node.right)];
  return [];
}

export function hardcoded(file: string, code: string): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const report = (node: ts.Node) => found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${node.getText().trim().slice(0, 80)}`);
  const visit = (node: ts.Node, logged: boolean) => {
    if (ts.isJsxText(node) && isWords(node.text)) report(node);
    if (ts.isJsxExpression(node) && node.expression && !ts.isJsxAttribute(node.parent)) literals(node.expression).forEach(report);
    if (ts.isJsxAttribute(node) && SPOKEN.has(node.name.getText()) && node.initializer)
      literals(ts.isJsxExpression(node.initializer) ? (node.initializer.expression ?? node.initializer) : node.initializer).forEach(report);
    if (ts.isCallExpression(node) && SAYS.test(node.expression.getText()) && node.arguments[0]) literals(node.arguments[0]).forEach(report);
    // `e instanceof Error ? e.message : String(e)`: only for the log.
    if (!logged && ts.isConditionalExpression(node) && /instanceof Error/.test(node.condition.getText()) && /\.message/.test(node.whenTrue.getText())) report(node);
    const inLog = logged || (ts.isCallExpression(node) && node.expression.getText().startsWith('logger.'));
    ts.forEachChild(node, (child) => visit(child, inLog));
  };
  visit(source, RAW_ERRORS.includes(file));
  return found;
}

describe('the guard', () => {
  it.each([
    ['text', '<p>Some words</p>'],
    ['a condition', '<p>{on ? "Some words" : t("a")}</p>'],
    ['a template', '<p>{`Some ${words}`}</p>'],
    ['a label', '<button aria-label="Close this" />'],
    ['a toast', 'showToast("It failed", "error")'],
    ['an error as it is', 'showToast(e instanceof Error ? e.message : String(e), "error")'],
  ])('finds %s', (_, code) => expect(hardcoded('x.tsx', code)).toHaveLength(1));
  it.each([
    ['texts of the language files', '<p title={t("a")}>{t("b")} · {n} →</p>'],
    ['names', '<h2>Ollama</h2>'],
    ['a class', '<p className={on ? "is-open" : "is-closed"} />'],
    ['the log', 'logger.error("It failed", [], { error: e instanceof Error ? e.message : String(e) })'],
  ])('leaves %s alone', (_, code) => expect(hardcoded('x.tsx', code)).toEqual([]));
});

it('every text of the app comes from the language files', () => {
  const root = join(__dirname, '..', '..');
  const files = sourceFiles(join(root, 'src')).filter((f) => /src\/(app|features|shared)\//.test(f));
  expect(files.flatMap((f) => hardcoded(f.slice(root.length + 1), readFileSync(f, 'utf8')))).toEqual([]);
});
