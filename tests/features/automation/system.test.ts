/** Which system the steps for the companion are for (ADR-0092 §14). Decision IDs: ADR-0001, ADR-0092. Covers TEST-AUTO-06. */
import { expect, it } from 'vitest';
import { detectSystem } from '@/features/automation/system';

const agent = (inside: string) => `Mozilla/5.0 (${inside}) AppleWebKit/537.36`;
it.each([
  ['windows', { userAgentData: { platform: 'Windows' }, userAgent: agent('Windows NT 10.0; Win64; x64'), maxTouchPoints: 10 }],
  ['windows', { userAgent: agent('Windows NT 10.0; Win64; x64; rv:150.0'), maxTouchPoints: 0 }],
  ['macos', { userAgentData: { platform: 'macOS' }, userAgent: agent('Macintosh; Intel Mac OS X 10_15_7'), maxTouchPoints: 0 }],
  ['macos', { userAgent: agent('Macintosh; Intel Mac OS X 10_15_7'), maxTouchPoints: 0 }],
  ['linux', { userAgent: agent('X11; Linux x86_64'), maxTouchPoints: 0 }],
  ['linux', { userAgent: agent('X11; Ubuntu; Linux x86_64; rv:150.0'), maxTouchPoints: 0 }],
  // It cannot run there. An iPad calls itself a Mac.
  [null, { userAgent: agent('Linux; Android 16; Pixel 10'), maxTouchPoints: 5 }],
  [null, { userAgent: agent('iPhone; CPU iPhone OS 26_0 like Mac OS X'), maxTouchPoints: 5 }],
  [null, { userAgent: agent('Macintosh; Intel Mac OS X 10_15_7'), maxTouchPoints: 5 }],
  [null, { userAgent: '', maxTouchPoints: 0 }],
])('%s: %o', (system, browser) => expect(detectSystem(browser)).toBe(system));
