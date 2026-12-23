/**
 * Shortening in the middle (ADR-0076 §3): what tells two names apart is often at their end.
 * Covers TEST-SHORTEN-01. Decision IDs: ADR-0076.
 */
import { expect, it } from 'vitest';
import { shortenMiddle } from '@/shared/shortenMiddle';

it.each([
  ['Serverraum', 10, 'Serverraum'],
  ['Serverraum 1', 10, 'Serve…um 1'],
  ['Serverraum 2', 10, 'Serve…um 2'],
  ['Serverraum 1', 9, 'Serv…um 1'],
  ['Mail  server  Köln', 12, 'Mail…Köln'],
  ['🏢🏢🏢🏢🏢🏢', 5, '🏢🏢…🏢🏢'],
])('%s in %i characters: %s', (text, max, short) => expect(shortenMiddle(text, max)).toBe(short));
