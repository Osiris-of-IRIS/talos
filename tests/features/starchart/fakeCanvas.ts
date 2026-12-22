/** A 2D context that records what is stroked, filled and written; jsdom has none. */
import { vi } from 'vitest';

export interface Drawn {
  strokes: { color: string; dash: number[]; curves: number }[];
  texts: string[];
  images: number;
  /** Fills of the whole canvas, by colour. */
  backgrounds: string[];
}

export function fakeContext(): { ctx: CanvasRenderingContext2D; drawn: Drawn } {
  const drawn: Drawn = { strokes: [], texts: [], images: 0, backgrounds: [] };
  let dash: number[] = [];
  let curves = 0;
  const state: Record<string, unknown> = {
    strokeStyle: '',
    beginPath: () => (curves = 0),
    bezierCurveTo: () => curves++,
    setLineDash: (d: number[]) => (dash = d),
    stroke: () => drawn.strokes.push({ color: String(state.strokeStyle), dash, curves }),
    fillText: (text: string) => drawn.texts.push(text),
    fillRect: (_x: number, _y: number, w: number) => void (w > 500 && drawn.backgrounds.push(String(state.fillStyle))),
    drawImage: () => drawn.images++,
    measureText: (text: string) => ({ width: text.length * 6 }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const ctx = new Proxy(state, {
    get: (target, key: string) => (key in target ? target[key] : () => {}),
    set: (target, key: string, value) => ((target[key] = value), true),
    has: (target, key) => key in target,
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

/** Every canvas of the page draws into one fake context and has a size. */
export function installFakeCanvas(width = 1200, height = 800): Drawn {
  const { ctx, drawn } = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
  vi.spyOn(HTMLCanvasElement.prototype, 'clientHeight', 'get').mockReturnValue(height);
  return drawn;
}
