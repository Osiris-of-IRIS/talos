/**
 * The ring as a PNG for slides (ADR-0076 §5): always with names, and with figures beside it. A picture has no style sheet,
 * so every colour is written into a copy of the drawing first; on black in the night colours, whatever the theme.
 * Decision IDs: ADR-0076, ADR-0075.
 */
import type { PngBackground } from '@/shared/PngExportMenu';
import { RING } from './geometry';

export interface RingFigure {
  value: string;
  label: string;
}

const WIDTH = 3840;
const FIGURES_WIDTH = 190;
const FIGURE_STEP = 88;
const SVG = 'http://www.w3.org/2000/svg';
const STYLES = [
  'fill', 'stroke', 'stroke-width', 'opacity', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline',
];

function textOf(className: string, x: number, y: number, content: string): SVGTextElement {
  const text = document.createElementNS(SVG, 'text');
  text.setAttribute('class', className);
  text.setAttribute('x', String(x));
  text.setAttribute('y', String(y));
  text.textContent = content;
  return text;
}

/** A drawing that needs nothing around it. */
export function standaloneRing(ring: SVGSVGElement, background: PngBackground, figures: readonly RingFigure[]): string {
  const copy = ring.cloneNode(true) as SVGSVGElement;
  copy.querySelectorAll('[data-live], title').forEach((e) => e.remove());
  figures.forEach(({ value, label }, i) => {
    const x = RING.width / 2 + FIGURES_WIDTH / 2;
    const y = (i - (figures.length - 1) / 2) * FIGURE_STEP;
    copy.append(textOf('ring-middle-value', x, y - 12, value), textOf('ring-middle-label', x, y + 20, label));
  });
  const width = RING.width + FIGURES_WIDTH;
  copy.setAttribute('viewBox', `${-RING.width / 2} ${-RING.height / 2} ${width} ${RING.height}`);
  copy.setAttribute('width', String(WIDTH));
  copy.setAttribute('height', String(Math.round((WIDTH * RING.height) / width)));

  const frame = document.createElement('div');
  frame.hidden = true;
  if (background === 'black') frame.dataset.theme = 'dark';
  frame.append(copy);
  document.body.append(frame);
  try {
    const elements = [copy, ...copy.querySelectorAll<SVGElement>('*')];
    const styles = elements.map((element) => {
      const computed = getComputedStyle(element);
      return STYLES.map((name) => `${name}:${computed.getPropertyValue(name)}`).join(';');
    });
    elements.forEach((element, i) => {
      element.setAttribute('style', styles[i]!);
      element.removeAttribute('class');
      element.removeAttribute('href');
    });
  } finally {
    frame.remove();
  }
  return new XMLSerializer().serializeToString(copy);
}

export async function ringToPng(ring: SVGSVGElement, background: PngBackground, figures: readonly RingFigure[]): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(standaloneRing(ring, background, figures))}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The browser offers no canvas of this size.');
  if (background === 'black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(image, 0, 0);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded.'))), 'image/png'),
  );
}
