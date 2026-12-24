/** Shorten in the middle: what tells two names apart is often at their end. Decision IDs: ADR-0076. */
export function shortenMiddle(text: string, max: number): string {
  const signs = [...text]; // not UTF-16 units: an emoji stays whole
  if (signs.length <= max) return text;
  const end = Math.floor((max - 1) / 2);
  return `${signs.slice(0, max - 1 - end).join('').trimEnd()}…${signs.slice(signs.length - end).join('').trimStart()}`;
}

const isSign = (sign: string | undefined) => sign !== undefined && /[\p{L}\p{N}]/u.test(sign);
/** No word goes across this place. */
const betweenWords = (signs: readonly string[], at: number) => !isSign(signs[at - 1]) || !isSign(signs[at]);

/** How many signs all names have in common at the start and, behind that, at the end. */
function commonEnds(names: readonly string[][]): [start: number, end: number] {
  const [first, ...others] = names as [string[], ...string[][]];
  const shortest = Math.min(...names.map((n) => n.length));
  let start = 0;
  while (start < shortest && others.every((n) => n[start] === first[start])) start++;
  let end = 0;
  while (end < shortest - start && others.every((n) => n.at(-1 - end) === first.at(-1 - end))) end++;
  return [start, end];
}

/**
 * Names that stand together (ADR-0076 §3): shortened in the middle, and those that would then look the same keep the part
 * that differs, as whole words where they fit: "Webserv…Nord…zentrum". Equal names stay equal. For few names, such as the
 * 24 of the ring: each round compares only names that still look the same.
 */
export function shortenNames(names: readonly string[], max: number): string[] {
  const short = new Map(names.map((name) => [name, shortenMiddle(name, max)]));
  const alike = new Map<string, string[]>();
  for (const [name, text] of short) alike.set(text, [...(alike.get(text) ?? []), name]);
  const edge = Math.floor(max / 5); // at least this much of the start and of the end
  const room = max - 2 - 2 * edge;
  for (const group of alike.values()) {
    if (group.length < 2 || room < 1) continue;
    const signs = group.map((name) => [...name]);
    const [start, end] = commonEnds(signs);
    let [from, to] = [start, end];
    while (!signs.every((s) => betweenWords(s, from))) from--;
    while (!signs.every((s) => betweenWords(s, s.length - to))) to--;
    if (signs.some((s) => s.length - from - to > room)) [from, to] = [start, end];
    const parts = shortenNames(signs.map((s) => s.slice(from, s.length - to).join('').trim()), room);
    group.forEach((name, i) => {
      const part = parts[i]!;
      if (!part) return; // the others have something more
      const rest = max - 2 - [...part].length;
      const [first, last] = [Math.ceil(rest / 2), Math.floor(rest / 2)];
      const all = signs[i]!;
      const before = from > first ? `${all.slice(0, first).join('').trimEnd()}…` : all.slice(0, from).join('');
      const after = to > last ? `…${all.slice(all.length - last).join('').trimStart()}` : all.slice(all.length - to).join('');
      short.set(name, `${before}${part}${after}`);
    });
  }
  return names.map((name) => short.get(name)!);
}
