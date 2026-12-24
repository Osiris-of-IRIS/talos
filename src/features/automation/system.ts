// The system of this computer, for the steps to start the companion (ADR-0092 §14). A guess from what the browser says: it only chooses
// what is shown first. Decision IDs: ADR-0092.
export const SYSTEMS = ['windows', 'macos', 'linux'] as const;
export type System = (typeof SYSTEMS)[number];

interface Browser {
  userAgent: string;
  maxTouchPoints: number;
  /** Chrome and Edge only. */
  userAgentData?: { platform?: string };
}

/** null: a phone or tablet, or unknown. */
export function detectSystem({ userAgent, maxTouchPoints, userAgentData }: Browser): System | null {
  const said = `${userAgentData?.platform ?? ''} ${userAgent}`;
  if (/android|iphone|ipad|ipod/i.test(said)) return null;
  if (/windows/i.test(said)) return 'windows';
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/mac/i.test(said)) return maxTouchPoints > 1 ? null : 'macos';
  return /linux/i.test(said) ? 'linux' : null;
}

export const SYSTEM_NAME: Record<System, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };

/** From the folder a browser saves to. */
export function startCommand(system: System | null, file: string): string {
  const start = `node ${file} serve`;
  if (!system) return start;
  return system === 'windows' ? `cd $HOME\\Downloads; ${start}` : `cd ~/Downloads && ${start}`;
}
