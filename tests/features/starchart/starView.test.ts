/**
 * The live starchart (ADR-0075 §4–§5): hover, click, drag, wheel and keyboard; draws only when needed; on a slow
 * device the last picture moves with the camera and is redrawn once it rests.
 * Decision IDs: ADR-0001, ADR-0075. Covers TEST-STAR-04.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { layoutStars } from '@/features/starchart/layout';
import * as render from '@/features/starchart/render';
import { StarView } from '@/features/starchart/StarView';
import { installFakeCanvas } from './fakeCanvas';
import { fakeGraph } from './fakeGraph';

let view: StarView;
let canvas: HTMLCanvasElement;
let base: ReturnType<typeof vi.spyOn>;
const onHover = vi.fn();
const onPick = vi.fn();
const graph = fakeGraph([[7]]);
const layout = layoutStars(graph);
const options = { graph, layout, clustered: true, kinds: new Set<never>(), captions: [''] };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
  installFakeCanvas();
  base = vi.spyOn(render, 'drawBase');
  onHover.mockClear();
  onPick.mockClear();
  canvas = document.body.appendChild(document.createElement('canvas'));
  canvas.setPointerCapture = () => {};
  view = new StarView(canvas, { onHover, onPick });
  view.update(options);
  vi.advanceTimersByTime(3000); // opened
});
afterEach(() => {
  view.destroy();
  canvas.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Where star `s` is: read from the hover the keyboard reports. */
function starPoint() {
  canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' }));
  const hover = onHover.mock.lastCall![0] as { star: number; x: number; y: number };
  onHover.mockClear();
  return hover;
}
const pointer = (type: string, x: number, y: number, id = 1) => {
  const e = new MouseEvent(type, { bubbles: true });
  Object.defineProperties(e, { offsetX: { value: x }, offsetY: { value: y }, pointerId: { value: id } });
  canvas.dispatchEvent(e);
};

it('draws nothing while nothing changes', () => {
  base.mockClear();
  vi.advanceTimersByTime(2000);
  expect(base).not.toHaveBeenCalled();
});

it('reports the star under the pointer once, without drawing the chart again; then its end', () => {
  const { star, x, y } = starPoint();
  pointer('pointermove', 5, 5);
  vi.advanceTimersByTime(500);
  onHover.mockClear();
  base.mockClear();
  pointer('pointermove', x + 2, y);
  pointer('pointermove', x + 3, y);
  vi.advanceTimersByTime(500);
  expect(onHover.mock.calls).toEqual([[{ star, x, y, side: expect.any(String) }]]);
  expect(base).not.toHaveBeenCalled();
  pointer('pointermove', 5, 5);
  expect(onHover).toHaveBeenLastCalledWith(null);
});

it('a click picks the star, a click on the sky nothing; a drag moves the chart and picks nothing', () => {
  const { star, x, y } = starPoint();
  pointer('pointerdown', x, y);
  pointer('pointerup', x, y);
  expect(onPick).toHaveBeenLastCalledWith(star);
  pointer('pointerdown', 5, 5);
  pointer('pointerup', 5, 5);
  expect(onPick).toHaveBeenLastCalledWith(null);
  onPick.mockClear();
  pointer('pointerdown', x, y);
  pointer('pointermove', x + 60, y);
  pointer('pointerup', x + 60, y);
  expect(onPick).not.toHaveBeenCalled();
  pointer('pointermove', x + 60, y);
  expect(onHover).toHaveBeenLastCalledWith(expect.objectContaining({ star, x: x + 60 }));
});

it('the wheel zooms around the pointer', () => {
  const { star, x, y } = starPoint();
  const e = new WheelEvent('wheel', { deltaY: -200, cancelable: true });
  Object.defineProperties(e, { offsetX: { value: x }, offsetY: { value: y } });
  canvas.dispatchEvent(e);
  expect(e.defaultPrevented).toBe(true);
  pointer('pointermove', x, y);
  const hover = onHover.mock.lastCall![0];
  expect(hover.star).toBe(star);
  expect(hover.x).toBeCloseTo(x, 3);
});

it('keyboard: Enter keeps a star open, Escape lets go; other keys stay with the browser', () => {
  const { star } = starPoint();
  const press = (key: string) => {
    const e = new KeyboardEvent('keydown', { key, cancelable: true });
    canvas.dispatchEvent(e);
    return e.defaultPrevented;
  };
  expect(press('Enter')).toBe(true);
  expect(onPick).toHaveBeenLastCalledWith(star);
  expect(press('Escape')).toBe(true);
  expect(onPick).toHaveBeenLastCalledWith(null);
  expect(press('Tab')).toBe(false);
});

it('exports the view as a large PNG: transparent in the colours of the theme, or on black in those of the night', async () => {
  const toBlob = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type) {
    done(new Blob([`${this.width}x${this.height}`], { type }));
  });
  const { star } = starPoint();
  view.pin(star);
  const highlight = vi.spyOn(render, 'drawHighlight');
  base.mockClear();
  const transparent = await view.toPng('transparent');
  expect(transparent.type).toBe('image/png');
  const [width, height] = (await transparent.text()).split('x').map(Number);
  expect(width).toBe(3840);
  // Cut to the chart: this one is a single small galaxy, in a window of 1200 x 800.
  const drawn = base.mock.lastCall![3] as render.Size;
  expect(drawn.width).toBeLessThan(1200);
  expect(height! / width!).toBeCloseTo(drawn.height / drawn.width, 2);
  const [x, y] = [(layout.galaxies[0]!.x - (base.mock.lastCall![2] as render.Camera).x), (layout.galaxies[0]!.y - (base.mock.lastCall![2] as render.Camera).y)];
  expect(Math.abs(x)).toBeLessThan(1); // in the middle, whatever the legend covers on screen
  expect(y).toBeLessThan(0); // its name is below it
  expect(base.mock.lastCall![5]).toBe('none');
  expect(highlight).toHaveBeenCalledTimes(1); // the open star, as on screen
  await view.toPng('black');
  expect(base.mock.lastCall![5]).toBe('black');
  expect(base.mock.lastCall![4]).toMatchObject({ dark: true, background: '#000000' });
  expect(document.querySelectorAll('[data-theme="dark"]')).toHaveLength(0); // the page keeps its theme
  toBlob.mockImplementation((done) => done(null));
  await expect(view.toPng('black')).rejects.toThrow();
});

it('a slow device moves the last picture, and draws a sharp one when the camera rests', () => {
  const drag = () => {
    pointer('pointerdown', 5, 5);
    for (let i = 1; i <= 6; i++) {
      pointer('pointermove', 5 + 20 * i, 5);
      vi.advanceTimersByTime(17);
    }
    pointer('pointerup', 125, 5);
  };
  base.mockClear();
  drag();
  expect(base.mock.calls.length).toBeGreaterThanOrEqual(5);
  // From here on drawing the chart takes 40 ms.
  let slow = 0;
  const now = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => now() + slow);
  base.mockImplementation(() => void (slow += 40));
  const cameraDrawn = () => base.mock.lastCall![2] as render.Camera;
  drag();
  vi.advanceTimersByTime(1000);
  const before = cameraDrawn();
  base.mockClear();
  drag();
  expect(base.mock.calls.length).toBeLessThanOrEqual(3);
  base.mockClear();
  vi.advanceTimersByTime(1000);
  expect(base).toHaveBeenCalledTimes(1);
  expect((before.x - cameraDrawn().x) * before.scale).toBeCloseTo(120, 3); // drawn where the drag ended
});
