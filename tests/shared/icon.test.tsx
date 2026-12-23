/**
 * One icon set instead of emoji (ADR-0011): how an icon is drawn and spoken, no emoji in what users see, and a name for
 * every button that is only an icon. Decision IDs: ADR-0001, ADR-0011. Covers TEST-ICON-01.
 */
import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Icon } from '@/shared/icon/Icon';
import { IconButton } from '@/shared/icon/IconButton';
import { ICON_PATHS } from '@/shared/icon/paths';

const src = join(process.cwd(), 'src');
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => /\.(tsx?|json)$/.test(f) && !f.startsWith('data/'));
/** Without comments, which may name a symbol. */
const codeOf = (file: string) =>
  readFileSync(join(src, file), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

describe('ADR-0011', () => {
  it('names every icon with the one it is in Lucide, each once', () => {
    const adr = readFileSync('docs/adr/ADR-0011-ui-symbol-conventions.md', 'utf8');
    const tool = readFileSync('tools/gen-icons.mjs', 'utf8').match(/const ICONS = \{([\s\S]*?)\n\};/)![1]!;
    const listed = [...adr.matchAll(/^\| `(\w+)` \| `([\w-]+)` \| (.+) \|$/gm)].map(([, name, lucide, meaning]) => ({ name, lucide, meaning }));
    const picked = [...tool.matchAll(/^ {2}(\w+): '([\w-]+)',$/gm)].map(([, name, lucide]) => `${name} ${lucide}`);
    expect(listed.map((i) => `${i.name} ${i.lucide}`)).toEqual(picked);
    expect(listed.map((i) => i.name)).toEqual(Object.keys(ICON_PATHS));
    for (const column of ['lucide', 'meaning'] as const) expect(new Set(listed.map((i) => i[column])).size).toBe(listed.length);
  });
});

describe('Icon', () => {
  it('is a picture for the eye only, unless it is given a name', () => {
    const { container, rerender } = render(<Icon name="ssp" />);
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('path')).toHaveAttribute('d', ICON_PATHS.ssp);
    rerender(<Icon name="ssp" label="System security plan" />);
    expect(screen.getByRole('img', { name: 'System security plan' })).toBeInTheDocument();
  });
});

describe('IconButton', () => {
  it('says what it does, to screen readers and as a tooltip', async () => {
    const onClick = vi.fn();
    render(<IconButton icon="delete" label="Delete Bonn" onClick={onClick} data-testid="b" />);
    const button = screen.getByRole('button', { name: 'Delete Bonn' });
    expect(button).toHaveAttribute('title', 'Delete Bonn');
    expect(button).toHaveAttribute('type', 'button');
    await userEvent.setup().click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe('source guard', () => {
  // Status signs and arrows are text and stand beside their word (ADR-0078). ⚠ is for <option>, which cannot hold a picture.
  const SIGNS = new Set('✓✗○½⇄⊘?–←→↔➜▾▸▴⚠');
  const pictograph = /[\u2300-\u23ff\u25a0-\u27bf\u2900-\u297f\u2b00-\u2bff\u{1f000}-\u{1faff}]\ufe0f?/gu;
  it('no emoji in what users see', () => {
    const found = files.flatMap((f) => [...codeOf(f).matchAll(pictograph)].filter(([s]) => !SIGNS.has(s)).map(([s]) => `${f}: ${s}`));
    expect(found).toEqual([]);
  });
  it('the warning sign is text only where an option needs it', () => {
    const uses = files.filter((f) => f.endsWith('.json')).flatMap((f) => [...codeOf(f).matchAll(/"(\w+)": "[^"]*⚠/g)].map((m) => m[1]));
    expect(new Set(uses)).toEqual(new Set(['gate_not_compliant_marker']));
    expect(files.filter((f) => f.endsWith('.tsx') && codeOf(f).includes('⚠'))).toEqual([]);
  });
  it('a button that is only an icon is an IconButton', () => {
    const found = files.filter((f) => /<button(?:(?!<\/button>)[\s\S])*?[^=]>\s*<Icon [^>]*\/>\s*<\/button>/.test(codeOf(f)) && !f.endsWith('IconButton.tsx'));
    expect(found).toEqual([]);
  });
});
