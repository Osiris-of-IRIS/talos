/**
 * <ControlDisplay> rendering. The tooltip exists only while it is shown. Decision IDs: ADR-0001, ADR-0016.
 * Fixture derived from BSI Stand-der-Technik-Bibliothek (CC-BY-SA-4.0). Covers TEST-CTRL-02.
 */
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ControlDisplay } from '@/features/shared/ControlDisplay';
import type { Control } from '@/models/control';
import sample from '../data/control-sample.json';

const control = sample as Control;

describe('ControlDisplay', () => {
  it('renders the headline as "{id} {title}" when no label', () => {
    render(<ControlDisplay control={control} />);
    expect(screen.getByTestId('control-headline')).toHaveTextContent('ASST.1.1.2 Zuweisung');
  });

  it('renders the statement with a coloured param token', () => {
    render(<ControlDisplay control={control} />);
    const param = screen.getByTestId('control-param');
    expect(param).toHaveTextContent('< zuständigen Personen oder Rollen >');
    expect(param).toHaveClass('control-param');
  });

  it('applies set-parameter overrides to the param token', () => {
    render(
      <ControlDisplay control={control} setParameters={[{ paramId: 'asst.1.1.2-prm1', values: ['den IT-Betrieb'] }]} />,
    );
    expect(screen.getByTestId('control-param')).toHaveTextContent('< den IT-Betrieb >');
  });

  it('tooltip shows id, uuid (alt-identifier), class, and all parts', async () => {
    render(<ControlDisplay control={control} />);
    expect(screen.queryByTestId('control-tooltip')).not.toBeInTheDocument();
    await userEvent.setup().hover(screen.getByTestId('control-headline'));
    const tip = screen.getByTestId('control-tooltip');
    expect(tip).toHaveTextContent('id: ASST.1.1.2');
    expect(tip).toHaveTextContent('uuid: b3a2e5a0-380a-4770-86e6-ea1d8d586ad7');
    expect(tip).toHaveTextContent('class: BSI-Stand-der-Technik-Kernel');
    const parts = within(tip).getAllByTestId('control-tooltip-part');
    expect(parts).toHaveLength(2); // statement + guidance
  });

  it('headline links to the external viewer when a url is given', () => {
    render(<ControlDisplay control={control} viewerUrl="https://bsi-community.github.io/Stand-der-Technik-Viewer/" />);
    const link = screen.getByTestId('control-headline');
    expect(link.tagName).toBe('A');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('href', 'https://bsi-community.github.io/Stand-der-Technik-Viewer/');
  });

  describe('tooltip', () => {
    const tip = () => screen.queryByTestId('control-tooltip');

    it('goes when the mouse leaves, but not on its way into the tooltip', async () => {
      const user = userEvent.setup();
      render(<ControlDisplay control={control} />);
      await user.hover(screen.getByTestId('control-headline'));
      // user-event does not say where the mouse goes, a browser does.
      fireEvent.mouseOut(screen.getByTestId('control-headline'), { relatedTarget: tip() });
      expect(tip()).toBeInTheDocument();
      fireEvent.mouseOut(tip()!, { relatedTarget: document.body });
      expect(tip()).not.toBeInTheDocument();
    });

    it('opens by keyboard, describes the control, stays while the focus is inside', async () => {
      const user = userEvent.setup();
      render(<><ControlDisplay control={control} viewerUrl="https://example.org/" /><button>next</button></>);
      const display = screen.getByTestId('control-display');
      expect(display).not.toHaveAttribute('aria-describedby');
      await user.tab();
      expect(display).toHaveFocus();
      expect(display).toHaveAttribute('aria-describedby', tip()!.id);
      await user.tab();
      expect(screen.getByTestId('control-headline')).toHaveFocus();
      expect(tip()).toBeInTheDocument();
      await user.tab();
      expect(tip()).not.toBeInTheDocument();
    });

    it('closes on Escape, wherever the focus is, and opens again next time', async () => {
      const user = userEvent.setup();
      render(<ControlDisplay control={control} />);
      await user.hover(screen.getByTestId('control-headline'));
      await user.keyboard('{Escape}');
      expect(tip()).not.toBeInTheDocument();
      await user.unhover(screen.getByTestId('control-display'));
      await user.hover(screen.getByTestId('control-headline'));
      expect(tip()).toBeInTheDocument();
    });
  });
});
