/**
 * The FAQ (ADR-0093): every question has its text in both languages, plain German, working links; search, one answer open at a time,
 * a link leads to one question, and few hints elsewhere. Decision IDs: ADR-0001, ADR-0093, ADR-0085. Covers TEST-FAQ-01.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { FaqPage } from '@/features/faq/FaqPage';
import { FAQ } from '@/features/faq/entries';
import { matchingIds } from '@/features/faq/search';
import { FAQ_HINTS } from '@/features/faq/hints';
import deFaq from '@/locales/faq.de.json';
import enFaq from '@/locales/faq.en.json';
import { I18nProvider } from '@/shared/i18n';
import { resolveTexts } from '@/shared/locales';
import { germanProblems } from '../plainGerman';
import { de, en } from '../resolvedTexts';

const ids = FAQ.flatMap((c) => c.entries.map((e) => e.id));
const show = (at = '/faq') =>
  render(
    <I18nProvider language="en">
      <MemoryRouter initialEntries={[at]}>
        <FaqPage />
      </MemoryRouter>
    </I18nProvider>,
  );
const questions = () => screen.getAllByTestId('faq-entry').map((e) => e.id);

describe('the content', () => {
  it('has each question once, with question and answer in both languages and nothing left over', () => {
    expect(new Set(ids).size).toBe(ids.length);
    const keys = ids.flatMap((id) => [`${id}.q`, `${id}.a`]).sort();
    for (const file of [deFaq, enFaq]) expect(Object.keys(file).filter((k) => !k.endsWith('.words')).sort()).toEqual(keys);
    for (const file of [deFaq, enFaq]) for (const k of Object.keys(file).filter((x) => x.endsWith('.words'))) expect(ids).toContain(k.replace('.words', ''));
  });
  it('is in plain German, and its references exist', () => {
    const own = Object.keys(deFaq);
    const resolved = resolveTexts({ ...de, ...deFaq });
    expect(germanProblems(Object.fromEntries(own.map((k) => [k, resolved[k]!])))).toEqual([]);
    expect(() => resolveTexts({ ...en, ...enFaq })).not.toThrow();
  });
  it('links to pages that exist, with a name that exists', () => {
    const app = readFileSync('src/app/App.tsx', 'utf8');
    for (const { to, label } of FAQ.flatMap((c) => c.entries.flatMap((e) => e.links ?? []))) {
      expect(app, to).toContain(`path="${to.split('?')[0]}"`);
      expect(de, label).toHaveProperty([label]);
    }
  });
});

describe('search', () => {
  const texts = { 'a.q': 'Wo sind meine Daten?', 'a.a': 'In Ihrem Browser. Größe egal.', 'b.q': 'Ist das sicher?', 'b.a': 'Ihre Daten bleiben hier.', 'b.words': 'Datenschutz DSGVO' };
  it('needs every word, anywhere; a question that has them comes first', () => {
    expect(matchingIds(['b', 'a'], texts, 'daten')).toEqual(['a', 'b']);
    expect(matchingIds(['a', 'b'], texts, 'daten browser')).toEqual(['a']);
    expect(matchingIds(['a', 'b'], texts, 'dsgvo')).toEqual(['b']);
  });
  it('does not mind accents, ß and capitals', () => expect(matchingIds(['a', 'b'], texts, 'GROSSE')).toEqual(['a']));
  it('empty: all, in their order', () => expect(matchingIds(['b', 'a'], texts, '  ')).toEqual(['b', 'a']));
});

describe('the page', () => {
  it('shows the questions by category, closed; a click opens one and closes the other', async () => {
    show();
    await screen.findAllByTestId('faq-entry');
    expect(questions()).toEqual(ids);
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(FAQ.length);
    const [first, second] = screen.getAllByTestId('faq-entry');
    await userEvent.click(within(first!).getByTestId('faq-question'));
    expect(first).toHaveAttribute('open');
    await userEvent.click(within(second!).getByTestId('faq-question'));
    expect(first).not.toHaveAttribute('open');
    expect(second).toHaveAttribute('open');
    await userEvent.click(within(second!).getByTestId('faq-question'));
    expect(second).not.toHaveAttribute('open');
  });
  it('a link opens its question', async () => {
    show('/faq?question=companion-safe');
    await waitFor(() => expect(document.getElementById('companion-safe')).toHaveAttribute('open'));
    expect(document.querySelectorAll('details[open]')).toHaveLength(1);
  });
  it('searches, says how many it found, and helps when it is nothing', async () => {
    show();
    await screen.findAllByTestId('faq-entry');
    await userEvent.type(screen.getByTestId('faq-search'), 'companion');
    expect(questions()).toContain('companion-safe');
    expect(questions().length).toBeLessThan(ids.length);
    expect(screen.getByTestId('faq-count')).toHaveTextContent(String(questions().length));
    await userEvent.clear(screen.getByTestId('faq-search'));
    await userEvent.type(screen.getByTestId('faq-search'), 'xyzzy');
    expect(screen.queryByTestId('faq-entry')).not.toBeInTheDocument();
    await userEvent.click(screen.getByTestId('faq-reset'));
    expect(questions()).toEqual(ids);
  });
});

it('hints are few, and each leads to a question that asks the same', () => {
  expect(FAQ_HINTS.length).toBeLessThanOrEqual(6);
  for (const id of FAQ_HINTS) {
    expect(ids).toContain(id);
    expect((deFaq as Record<string, string>)[`${id}.q`]).toBe(`@faq_hint_${id}`);
    expect((enFaq as Record<string, string>)[`${id}.q`]).toBe(`@faq_hint_${id}`);
  }
});
