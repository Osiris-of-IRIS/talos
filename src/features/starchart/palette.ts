/** The colours of the starchart, read from the CSS tokens of starchart.css so both themes stay in one place (ADR-0010, ADR-0075 §4). */
import type { PracticeFocus } from '@/models/practice';
import type { EdgeKind } from './graph';

export interface Palette {
  dark: boolean;
  background: string;
  /** Centre of the background. */
  glow: string;
  text: string;
  muted: string;
  bronze: string;
  /** Core of a star. */
  star: string;
  /** Soft colours of clusters and nebulae; no relationship colour. */
  tints: string[];
  /** Clusters that are BSI's practices (ADR-0080). */
  practices: Record<PracticeFocus, string>;
  kinds: Record<EdgeKind, string>;
}

export function readPalette(element: Element): Palette {
  const style = getComputedStyle(element);
  const color = (name: string) => style.getPropertyValue(`--star-${name}`).trim() || '#888888';
  return {
    dark: element.closest<HTMLElement>('[data-theme]')?.dataset.theme === 'dark',
    background: color('background'),
    glow: color('glow'),
    text: color('text'),
    muted: color('muted'),
    bronze: color('bronze'),
    star: color('core'),
    tints: [1, 2, 3, 4].map((n) => color(`tint-${n}`)),
    practices: {
      methodology: color('methodology'),
      risk: color('risk'),
      organizational: color('organizational'),
      technical: color('technical'),
    },
    kinds: {
      equal: color('equal'),
      subset: color('subset'),
      superset: color('superset'),
      intersects: color('intersects'),
      other: color('other'),
      related: color('related'),
      required: color('required'),
    },
  };
}

/** The night colours on pure black, whatever theme the page has: its light ink would not show on black. */
export function readNightPalette(): Palette {
  const night = document.createElement('div');
  night.dataset.theme = 'dark';
  night.hidden = true;
  const chart = night.appendChild(document.createElement('div'));
  chart.className = 'starchart';
  document.body.appendChild(night);
  try {
    return { ...readPalette(chart), background: '#000000' };
  } finally {
    night.remove();
  }
}

/** Kinds drawn as dashed lines: a second sign next to the colour. */
export const DASHED: ReadonlySet<EdgeKind> = new Set(['intersects', 'other']);

/** A `#rrggbb` colour with an alpha: a gradient must end in its own colour, as `transparent` is black in between. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  return hex ? `rgba(${hex.slice(1).map((h) => parseInt(h, 16)).join(',')},${alpha})` : 'transparent';
}
