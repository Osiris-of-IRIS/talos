/**
 * A table whose rows become blocks where there is little room (ADR-0079): it stays a table for screen readers, and every cell
 * knows the name of its column. Covers TEST-TABLE-01. Decision IDs: ADR-0079.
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
