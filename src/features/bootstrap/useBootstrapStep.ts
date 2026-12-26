/**
 * The open step of the bootstrap assistant, in the address (`?step=2`), so that "back" and "forward" of the browser work (ADR-0111 §2).
 * The second step needs a choice: without one, after a reload, it is the first again.
 */
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

export function useBootstrapStep(chosen: boolean) {
  const [params, setParams] = useSearchParams();
  const asked = params.get('step') === '2';
  const step: 1 | 2 = asked && chosen ? 2 : 1;
  const heading = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);

  // Otherwise choosing a source would open the second step by itself.
  useEffect(() => {
    if (asked && !chosen) setParams({}, { replace: true });
  }, [asked, chosen, setParams]);

  // The button is at the end of a step, and the next one starts at its top.
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    heading.current?.focus();
    heading.current?.scrollIntoView?.({ block: 'start' });
  }, [step]);

  return { step, heading, go: (next: 1 | 2) => setParams(next === 2 ? { step: '2' } : {}) };
}
