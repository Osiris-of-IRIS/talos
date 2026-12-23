/** Shorten in the middle: what tells two names apart is often at their end. Decision IDs: ADR-0076. */
export function shortenMiddle(text: string, max: number): string {
  const signs = [...text]; // not UTF-16 units: an emoji stays whole
  if (signs.length <= max) return text;
  const end = Math.floor((max - 1) / 2);
  return `${signs.slice(0, max - 1 - end).join('').trimEnd()}…${signs.slice(signs.length - end).join('').trimStart()}`;
}
