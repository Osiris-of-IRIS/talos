/**
 * One look for form fields (ADR-0082): the label above, the hint below and connected to the field, and a file field that
 * speaks the language of the app and takes a dropped file. Decision IDs: ADR-0001, ADR-0082. Covers TEST-FIELD-01.
 */
import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Field } from '@/shared/form/Field';
import { FileField } from '@/shared/form/FileField';
import { DatalistInput } from '@/shared/DatalistInput';
import { EntitySearchField } from '@/shared/EntitySearchField';
import { MarkupEditor } from '@/shared/MarkupEditor';
import { VersionStrategySelect } from '@/features/shared/VersionStrategySelect';

describe('Field', () => {
  it.each([
    ['a list of suggestions', <DatalistInput value="" onChange={vi.fn()} options={[]} listId="l" />],
    ['a search', <EntitySearchField value="" onChange={vi.fn()} items={[]} />],
    ['the text editor', <MarkupEditor value="" onChange={vi.fn()} />],
    ['a dropdown', <VersionStrategySelect value="manual" onChange={vi.fn()} testId="v" />],
  ])('describes our own controls too: %s', (_, control) => {
    render(
      <Field label="Label" hint="The hint" composite>
        {control}
      </Field>,
    );
    expect(document.querySelector('input, textarea, select')).toHaveAccessibleDescription('The hint');
  });

  it('describes the control when something else stands behind it', () => {
    render(
      <Field label="Source" hint="The hint">
        <input />
        {false}
        <small>found</small>
      </Field>,
    );
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('The hint');
    expect(screen.getByText('found')).not.toHaveAttribute('aria-describedby');
  });

  it('names its control and describes it with the hint', () => {
    render(
      <Field label="Language" hint="e.g. de, en">
        <input />
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'Language' });
    expect(input).toHaveAccessibleDescription('e.g. de, en');
  });
  it('keeps a description the control already has', () => {
    render(
      <>
        <p id="own">Own.</p>
        <Field label="A" hint="Hint.">
          <input aria-describedby="own" />
        </Field>
      </>,
    );
    expect(screen.getByRole('textbox')).toHaveAccessibleDescription('Own. Hint.');
  });
  it('a click on the name of a text editor writes, it does not press "bold"', async () => {
    const onChange = vi.fn();
    render(
      <Field label="Remarks" composite>
        <MarkupEditor value="text" onChange={onChange} ariaLabel="Remarks" />
      </Field>,
    );
    await userEvent.setup().click(screen.getByText('Remarks'));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox')).toHaveFocus();
  });
});

describe('FileField', () => {
  function Example({ onFile = () => {} }: { onFile?: (f: File | null) => void }) {
    const [file, setFile] = useState<File | null>(null);
    return (
      <FileField
        label="Assets"
        accept=".csv,text/csv"
        file={file}
        onFile={(f) => {
          setFile(f);
          onFile(f);
        }}
        dataTestId="f"
      />
    );
  }
  const csv = new File(['a'], 'assets.csv', { type: 'text/csv' });
  const drop = (files: File[]) => {
    const target = screen.getByTestId('f-drop');
    const event = createEvent.drop(target, { dataTransfer: { files } });
    fireEvent(target, event);
    return event;
  };

  it('shows the chosen file, can be cleared, and takes the same file again', async () => {
    const user = userEvent.setup();
    const onFile = vi.fn();
    render(<Example onFile={onFile} />);
    expect(screen.getByText('No file chosen')).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Assets/), csv);
    expect(screen.getByText('assets.csv')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove assets.csv' }));
    expect(screen.getByText('No file chosen')).toBeInTheDocument();
    await user.upload(screen.getByLabelText(/Assets/), csv);
    expect(onFile.mock.calls.map(([f]) => (f as File | null)?.name)).toEqual(['assets.csv', undefined, 'assets.csv']);
  });
  it('takes a dropped file, and never lets the browser open it instead', () => {
    render(<Example />);
    expect(drop([csv]).defaultPrevented).toBe(true);
    expect(screen.getByText('assets.csv')).toBeInTheDocument();
  });
  it('refuses a file of another kind and says so', () => {
    render(<Example />);
    drop([new File(['a'], 'photo.png', { type: 'image/png' })]);
    expect(screen.getByRole('alert')).toHaveTextContent('photo.png');
    expect(screen.queryByText('No file chosen')).toBeInTheDocument();
  });
});
