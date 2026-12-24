/**
 * What counts as unsaved (ADR-0096 §1): what the user changed, not what the page fills in itself; nothing after saving, after
 * typing it back, or once the page is gone. Decision IDs: ADR-0001, ADR-0096. Covers TEST-LEAVE-01.
 */
import { expect, it } from 'vitest';
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { forgetUnsavedChanges, hasUnsavedChanges, useUnsavedChanges } from '@/shared/unsavedChanges';

let fillIn: (value: { a: string } | null) => void;
let saved: () => void;
function Page({ start }: { start: { a: string } | null }) {
  const [value, setValue] = useState(start);
  fillIn = setValue;
  saved = useUnsavedChanges(value);
  return <input value={value?.a ?? ''} onChange={(e) => setValue({ a: e.target.value })} />;
}
const type = (text: string) => fireEvent.input(screen.getByRole('textbox'), { target: { value: text } });
const later = async (value: { a: string }) => {
  const { act } = await import('@testing-library/react');
  act(() => fillIn(value));
};

it('only what the user changes; typed back, it is as before', () => {
  render(<Page start={{ a: 'x' }} />);
  expect(hasUnsavedChanges()).toBe(false);
  type('xy');
  expect(hasUnsavedChanges()).toBe(true);
  type('x');
  expect(hasUnsavedChanges()).toBe(false);
});

it('not what the page fills in before', async () => {
  render(<Page start={{ a: '' }} />);
  await later({ a: 'default creator' });
  expect(hasUnsavedChanges()).toBe(false);
  type('me');
  expect(hasUnsavedChanges()).toBe(true);
});

it('a document that arrives after the first key press is no change', async () => {
  render(<Page start={null} />);
  fireEvent.keyDown(document.body, { key: 'Tab' });
  await later({ a: 'stored' });
  expect(hasUnsavedChanges()).toBe(false);
  type('new');
  expect(hasUnsavedChanges()).toBe(true);
});

it('nothing after saving, until the next change; nothing once the page is gone', () => {
  const { unmount } = render(<Page start={{ a: 'x' }} />);
  type('y');
  saved();
  expect(hasUnsavedChanges()).toBe(false);
  type('z');
  expect(hasUnsavedChanges()).toBe(true);
  unmount();
  expect(hasUnsavedChanges()).toBe(false);
});

it.each([
  ['after saving', () => saved()],
  ['after leaving without saving', () => forgetUnsavedChanges()],
])('the next document in the same editor is a new start, %s', async (_, leave) => {
  render(<Page start={{ a: 'x' }} />);
  type('y');
  leave();
  expect(hasUnsavedChanges()).toBe(false);
  await later({ a: 'another document' });
  expect(hasUnsavedChanges()).toBe(false);
  type('z');
  expect(hasUnsavedChanges()).toBe(true);
});

it('compares with what is stored, if that is given', () => {
  const Form = ({ stored }: { stored: string }) => {
    useUnsavedChanges(['b'], [stored]);
    return null;
  };
  const { rerender } = render(<Form stored="a" />);
  expect(hasUnsavedChanges()).toBe(true);
  rerender(<Form stored="b" />);
  expect(hasUnsavedChanges()).toBe(false);
});
