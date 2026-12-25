// What an AI client is told to carry out an audit (ADR-0104 §2): the text the companion offers as its command, for those that know no such
// commands. Written once, in `tools/companion/prompts.json`. Decision IDs: ADR-0104.
import prompts from '../../../tools/companion/prompts.json';

export function auditPrompt(plan: string): string {
  const { text } = prompts.find((p) => p.name === 'audit')!;
  return text.join('\n').replaceAll('{plan}', () => JSON.stringify(plan));
}

/** The same in Claude Code, which makes a command of it. */
export const claudeCommand = (plan: string) => `/mcp__talos__audit ${plan}`;
