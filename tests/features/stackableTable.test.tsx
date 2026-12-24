/**
 * A table whose rows become blocks where there is little room (ADR-0079): it stays a table for screen readers, and every cell
 * knows the name of its column. A control in a header has a labelled twin above the blocks. Covers TEST-TABLE-01. Decision IDs: ADR-0079.
 */
import { it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StackableTable, StackCell, StackRow } from '@/features/shared/StackableTable';

it('keeps its roles whatever the layout, and names the column in each cell (TEST-TABLE-01)', () => {
  render(
    <StackableTable testId="t" columns={['Control', 'Owner']}>
      <StackRow>
        <StackCell label="Control">K1</StackCell>
        <StackCell label="Owner">Ada</StackCell>
      </StackRow>
    </StackableTable>,
  );
  // Explicit: a browser drops the implicit roles once CSS changes `display`.
  expect(screen.getByTestId('t')).toHaveAttribute('role', 'table');
  for (const role of ['row', 'columnheader', 'cell']) for (const e of screen.getAllByRole(role)) expect(e).toHaveAttribute('role', role);
  expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Control', 'Owner']);
  expect(screen.getByRole('cell', { name: 'Ada' })).toHaveAttribute('data-label', 'Owner');
});

it('compact: a control in the header moves above the blocks, where the header is out of sight (TEST-TABLE-01)', () => {
  render(
    <StackableTable testId="t" compact columns={[{ spoken: 'Selection', control: <input type="checkbox" aria-label="Select all" /> }, 'Name']} whenStacked={<button>All</button>}>
      <StackRow>
        <StackCell />
        <StackCell label="Name">Ada</StackCell>
      </StackRow>
    </StackableTable>,
  );
  expect(screen.getByTestId('t').closest('.stackable-frame')).toHaveClass('stackable-frame--compact');
  expect(screen.getAllByRole('columnheader')[0]).toContainElement(screen.getByLabelText('Select all'));
  expect(screen.getByRole('button', { name: 'All' }).closest('.stackable-when-stacked')).not.toBeNull();
});

it('named rows: the first cell is the title of its block, every other one says its column (TEST-TABLE-01)', () => {
  render(
    <StackableTable testId="t" compact="named" columns={['SSP', 'Planned']}>
      <StackRow>
        <StackCell label="SSP">Mail</StackCell>
        <StackCell label="Planned">3</StackCell>
      </StackRow>
    </StackableTable>,
  );
  expect(screen.getByTestId('t').closest('.stackable-frame')).toHaveClass('stackable-frame--compact', 'stackable-frame--named');
});
