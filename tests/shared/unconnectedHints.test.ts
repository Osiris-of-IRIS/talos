/**
 * A hint belongs to something: it has an id that a control or group names in `aria-describedby`, stands inside a label, or is the
 * `hint` of a `<Field>` (ADR-0082 §2). What introduces a page or a list is on the list below. Reads the source as TypeScript does.
 * Decision IDs: ADR-0001, ADR-0082. Covers TEST-FIELD-03.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { sourceFiles } from '../sourceFiles';

/** Hints that describe no control, and what they stand for. */
const INTRODUCES: Record<string, string> = {
  ap_editor_controls_hint: 'the table below it',
  ap_filters_hint: 'the filters behind "Filters", each a field with its own label',
  ar_editor_hint: 'the table below it',
  arch_dependents_hint: 'a list of assets',
  ci_control_unresolved_hint: 'a warning in place of the control',
  compliance_panel_hint: 'a list of findings',
  modify_unresolved_hint: 'a warning above the table',
  identity_dialog_conflict_hint: 'the dialog',
  poam_editor_hint: 'the table below it',
  register_review_hint: 'the state of the risk above it',
  'requirement_state_${state}_hint': 'the state of a requirement',
  profile_imports_nested_unresolved_hint: 'a warning about the import, not about a field',
};

export function unconnected(code: string): string[] {
  const source = ts.createSourceFile('x.tsx', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const attribute = (node: ts.JsxElement, name: string) =>
    node.openingElement.attributes.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === name);
  const described: string[] = [];
  const hints: { key: string; element: ts.JsxElement }[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText() === 'aria-describedby') described.push(node.initializer?.getText() ?? '');
    if (ts.isJsxElement(node))
      for (const child of node.children) {
        const key = ts.isJsxExpression(child) && /^t\(\s*['"`]([\w${}-]*_hint)['"`]/.exec(child.expression?.getText() ?? '')?.[1];
        if (key) hints.push({ key, element: node });
      }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const isConnected = (element: ts.JsxElement) => {
    const id = attribute(element, 'id')?.initializer?.getText().replace(/^\{|\}$/g, '');
    if (id && described.some((d) => d.includes(id))) return true;
    for (let up: ts.Node = element; up; up = up.parent) {
      if (ts.isJsxAttribute(up) && up.name.getText() === 'hint') return true;
      if (ts.isJsxElement(up) && up.openingElement.tagName.getText() === 'label') return true;
    }
    return false;
  };
  return hints.filter(({ element }) => !isConnected(element)).map(({ key }) => key);
}

describe('the guard', () => {
  it.each([
    ['a hint that stands alone', `<p><small>{t('a_hint')}</small></p>`, ['a_hint']],
    ['an id nobody names', `<p><input /><small id={x}>{t('a_hint')}</small></p>`, ['a_hint']],
    ['an id a control names', `<p><input aria-describedby={x} /><small id={x}>{t('a_hint')}</small></p>`, []],
    ['one of two ids', '<p><input aria-describedby={on ? `${x}-a` : undefined} /><small id={`${x}-a`}>{t("a_hint")}</small></p>', []],
    ['a hint inside a label', `<label><input /> <small>{t('a_hint')}</small></label>`, []],
    ['a hint of a field', `<Field hint={<b>{t('a_hint')}</b>} />`, []],
    ['other texts', `<small>{t('intro')}</small>`, []],
  ])('%s', (_, code, found) => expect(unconnected(code)).toEqual(found));
});

it('every hint of the app is connected, or introduces something', () => {
  const src = join(__dirname, '..', '..', 'src');
  const found = sourceFiles(src).filter((f) => f.endsWith('.tsx')).flatMap((f) => unconnected(readFileSync(f, 'utf8')));
  expect(found.filter((key) => !(key in INTRODUCES))).toEqual([]);
  // An entry nobody needs any more goes.
  expect(Object.keys(INTRODUCES).filter((key) => !found.includes(key))).toEqual([]);
});
