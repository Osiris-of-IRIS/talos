/**
 * The live starchart on a canvas: camera, pointer, wheel, touch, keyboard and movement (ADR-0075 §4–§5).
 * Draws only when something changes. The chart itself is kept as a picture and drawn again only when the camera
 * or its content moves, so highlighting a star costs the same for 50 stars as for 5,000.
 * Framework-free; `<StarCanvas>` connects it to React. Decision IDs: ADR-0075.
 */
import { relationsOf, type EdgeKind, type StarGraph } from './graph';
import { nearestStar, starInDirection, type Positions, type StarLayout } from './layout';
import { readNightPalette, readPalette, type Palette } from './palette';
import type { PngBackground } from '@/shared/PngExportMenu';
import { drawBase, drawHighlight, LABEL_REACH, type Camera, type Scene, type Size } from './render';

export interface StarViewOptions {
  graph: StarGraph;
  layout: StarLayout;
  clustered: boolean;
  kinds: ReadonlySet<EdgeKind>;
  captions: readonly string[];
}
export interface Hover {
  star: number;
  /** On the canvas, in CSS pixels. */
  x: number;
  y: number;
  /** The side of the star with fewer of its relationships: a card there hides less. */
  side: 'left' | 'right';
}
interface Callbacks {
  onHover: (hover: Hover | null) => void;
  /** A star was clicked, or the empty sky (null). */
  onPick: (star: number | null) => void;
}

/** Width of an exported picture: sharp on a 4K screen. */
const EXPORT_WIDTH = 3840;
const MAX_EXPORT_HEIGHT = 7680;
/** How much of the chart stays visible behind a highlighted star. */
const DIMMED = 0.32;
const MIN_SCALE = 0.05;
const MAX_SCALE = 14;
const HOVER_REACH = 16;
/** The card with its distance to the star. */
const CARD_WIDTH = 480;
/** A press that moves less is a click. */
const CLICK_REACH = 5;
/** A device that needs longer to draw the chart moves the last picture while the camera moves. */
const SLOW_FRAME_MS = 14;
const OPEN_MS = 1500;
const MOVE_MS = 700;
const FADE_MS = 160;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const easeOut = (t: number) => 1 - (1 - t) ** 3;

interface Tween {
  start: number;
  ms: number;
}
const progress = (tween: Tween | null, now: number) => (tween ? clamp((now - tween.start) / tween.ms, 0, 1) : 1);

export class StarView {
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly picture = document.createElement('canvas');
  private options!: StarViewOptions;
  private palette: Palette;
  private positions: Positions = { x: new Float32Array(0), y: new Float32Array(0) };
  private width = 0;
  private height = 0;
  private ratio = 1;
  private camera: Camera = { x: 0, y: 0, scale: 1 };
  private flight: (Tween & { from: Camera; to: Camera }) | null = null;
  private opening: Tween | null = null;
  private clustered = 1;
  private regroup: (Tween & { from: number; to: number }) | null = null;
  /** What changed since the picture was drawn: only the camera, or what it shows. */
  private stale: 'no' | 'camera' | 'content' = 'content';
  private pictureCamera: Camera = this.camera;
  private pictureTime = 0;
  /** How long the last picture took. */
  private cost = 0;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private hovered = -1;
  private pinned = -1;
  /** The star drawn as highlighted, still while it fades out. */
  private lit = -1;
  private strength = 0;
  private lastFrame = 0;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pressed: { x: number; y: number; moved: boolean } | null = null;
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  private readonly stop = new AbortController();
  private readonly watcher: ResizeObserver;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: Callbacks,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.palette = readPalette(canvas);
    const on = <K extends keyof HTMLElementEventMap>(type: K, listener: (e: HTMLElementEventMap[K]) => void) =>
      canvas.addEventListener(type, listener, { signal: this.stop.signal, passive: false });
    on('pointerdown', this.onDown);
    on('pointermove', this.onMove);
    on('pointerup', this.onUp);
    on('pointercancel', this.onUp);
    on('pointerleave', () => this.hover(-1));
    on('wheel', this.onWheel);
    on('keydown', this.onKey);
    on('blur', () => this.hover(-1));
    this.watcher = new ResizeObserver(() => this.resize());
    this.watcher.observe(canvas);
    this.resize();
  }

  destroy() {
    this.stop.abort();
    this.watcher.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.settle);
  }

  update(options: StarViewOptions) {
    const before = this.options as StarViewOptions | undefined;
    this.options = options;
    const now = performance.now();
    if (before?.layout !== options.layout) {
      this.hovered = this.pinned = this.lit = -1;
      this.strength = 0;
      this.clustered = options.clustered ? 1 : 0;
      this.regroup = null;
      this.positions = { x: new Float32Array(options.graph.stars.length), y: new Float32Array(options.graph.stars.length) };
      this.opening = this.still ? null : { start: now, ms: OPEN_MS };
      this.fit(false);
    } else if (before.clustered !== options.clustered) {
      const to = options.clustered ? 1 : 0;
      if (this.still) this.clustered = to;
      else this.regroup = { start: now, ms: MOVE_MS * 1.4, from: this.clustered, to };
    }
    this.redraw();
  }

  /** After a change of the theme. */
  refreshColors() {
    this.palette = readPalette(this.canvas);
    this.redraw();
  }

  pin(star: number | null) {
    this.pinned = star ?? -1;
    this.invalidate();
  }

  zoom(factor: number, x = this.width / 2, y = this.height / 2) {
    const from = this.flight ? this.flight.to : this.camera;
    const scale = clamp(from.scale * factor, MIN_SCALE, MAX_SCALE);
    // The point under the pointer stays where it is.
    const [dx, dy] = [x - this.width / 2, y - this.height / 2];
    this.flyTo({ x: from.x + dx / from.scale - dx / scale, y: from.y + dy / from.scale - dy / scale, scale }, 220);
  }

  /** Everything in view. */
  fit(animated = true) {
    if (!this.options || this.width === 0) return;
    const { bounds, galaxies } = this.options.layout;
    // Free of the bar above, the legend on the left and the names below.
    const legend = this.width > 1000 ? 280 : 0;
    const [above, below] = [80, 95];
    const room = { width: this.width - legend - 30, height: this.height - above - below };
    let scale = clamp(Math.min(room.width / (bounds.right - bounds.left), room.height / (bounds.bottom - bounds.top)), MIN_SCALE, 2.5);
    let [left, right] = [0, 0];
    // Names keep their size: a small galaxy at the edge needs more room than its ring.
    for (let i = 0; i < 6; i++) {
      left = Math.min(...galaxies.map((g) => g.x * scale - Math.max(g.r * scale, LABEL_REACH)), 0);
      right = Math.max(...galaxies.map((g) => g.x * scale + Math.max(g.r * scale, LABEL_REACH)), 0);
      if (right - left <= room.width || scale === MIN_SCALE) break;
      scale = Math.max(MIN_SCALE, (scale * room.width) / (right - left));
    }
    const camera = { x: (left + right - legend) / 2 / scale, y: (bounds.top + bounds.bottom + (below - above) / scale) / 2, scale };
    if (animated) this.flyTo(camera);
    else {
      this.flight = null;
      this.camera = camera;
      this.redraw();
    }
  }

  /** Moves the camera to a star, close enough to read the names around it. */
  show(star: number) {
    const target = this.targetPositions();
    this.flyTo({ x: target.x[star]!, y: target.y[star]!, scale: Math.max(this.camera.scale, 2.2) }, MOVE_MS * 1.4);
  }

  /**
   * The current view as a picture, cut to the chart: on black in the night colours, or transparent in
   * the colours of the theme (light slides: use the light theme). An open star stays highlighted.
   */
  async toPng(background: PngBackground): Promise<Blob> {
    const { size, camera } = this.chartInView();
    const pixelRatio = Math.min(Math.max(this.ratio, EXPORT_WIDTH / size.width), MAX_EXPORT_HEIGHT / size.height);
    const palette = background === 'black' ? readNightPalette() : readPalette(this.canvas);
    const { graph, layout, kinds, captions } = this.options;
    const scene: Scene = { graph, layout, positions: this.positions, clustered: this.clustered, kinds, captions, lines: 1, pixelRatio };
    const layer = () => {
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(size.width * pixelRatio);
      canvas.height = Math.round(size.height * pixelRatio);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('The browser offers no canvas of this size.');
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      return { canvas, ctx };
    };
    const chart = layer();
    drawBase(chart.ctx, scene, camera, size, palette, background === 'black' ? 'black' : 'none');
    let picture = chart;
    if (this.pinned >= 0) {
      picture = layer();
      if (background === 'black') {
        picture.ctx.fillStyle = palette.background;
        picture.ctx.fillRect(0, 0, size.width, size.height);
      }
      picture.ctx.globalAlpha = DIMMED;
      picture.ctx.drawImage(chart.canvas, 0, 0, size.width, size.height);
      picture.ctx.globalAlpha = 1;
      drawHighlight(picture.ctx, scene, camera, size, palette, { star: this.pinned, strength: 1, time: null });
    }
    return new Promise((resolve, reject) =>
      picture.canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded.'))), 'image/png'),
    );
  }

  /** The part of the view the galaxies and their names take: on screen, space is left for the legend. */
  private chartInView(): { size: Size; camera: Camera } {
    const { x, y, scale } = this.camera;
    const discs = this.options.layout.galaxies.map((g) => {
      const [cx, cy, r] = [(g.x - x) * scale + this.width / 2, (g.y - y) * scale + this.height / 2, g.r * scale];
      const reach = Math.max(r + 24, LABEL_REACH + 16);
      return { left: cx - reach, right: cx + reach, top: cy - r - 36, bottom: cy + r + 96 };
    });
    const left = Math.max(0, Math.min(...discs.map((d) => d.left)));
    const right = Math.min(this.width, Math.max(...discs.map((d) => d.right)));
    const top = Math.max(0, Math.min(...discs.map((d) => d.top)));
    const bottom = Math.min(this.height, Math.max(...discs.map((d) => d.bottom)));
    if (right - left < 50 || bottom - top < 50) return { size: { width: this.width, height: this.height }, camera: this.camera };
    return {
      size: { width: right - left, height: bottom - top },
      camera: { x: x + ((left + right) / 2 - this.width / 2) / scale, y: y + ((top + bottom) / 2 - this.height / 2) / scale, scale },
    };
  }

  private flyTo(to: Camera, ms = MOVE_MS) {
    if (this.still) {
      this.camera = to;
      this.flight = null;
    } else this.flight = { start: performance.now(), ms, from: this.camera, to };
    this.redraw('camera');
  }

  private targetPositions(): Positions {
    return this.options.clustered ? this.options.layout.clustered : this.options.layout.free;
  }

  private resize() {
    const { clientWidth, clientHeight } = this.canvas;
    this.width = clientWidth;
    this.height = clientHeight;
    this.ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const c of [this.canvas, this.picture]) {
      c.width = Math.max(1, Math.round(clientWidth * this.ratio));
      c.height = Math.max(1, Math.round(clientHeight * this.ratio));
    }
    this.fit(false);
    this.redraw();
  }

  // ------------------------------------------------------------ drawing

  private redraw(what: 'camera' | 'content' = 'content') {
    if (this.stale !== 'content') this.stale = what;
    this.invalidate();
  }
  private invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private readonly draw = (now: number) => {
    this.frame = 0;
    if (!this.options || this.width === 0) return;
    const moving = this.advance(now);
    const target = this.hovered >= 0 ? this.hovered : this.pinned;
    if (target >= 0 && target !== this.lit) this.lit = target;
    const step = this.still ? 1 : clamp((now - this.lastFrame) / FADE_MS, 0.05, 0.5);
    this.strength = clamp(this.strength + (target >= 0 ? step : -step), 0, 1);
    this.lastFrame = now;
    this.paint(now);
    const flowing = target >= 0 && !this.still && this.options.graph.edgesOf[target]!.length > 0;
    const fading = target >= 0 ? this.strength < 1 : this.strength > 0;
    if (moving) this.redraw(this.flight && !this.regroup && !this.opening ? 'camera' : 'content');
    else if (flowing || fading) this.invalidate();
  };

  /** Moves what is on its way; true while something is. */
  private advance(now: number): boolean {
    const { layout, graph } = this.options;
    if (this.flight) {
      const t = progress(this.flight, now);
      const { from, to } = this.flight;
      const e = ease(t);
      this.camera = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        scale: from.scale * (to.scale / from.scale) ** e,
      };
      if (t === 1) this.flight = null;
    }
    if (this.regroup) {
      const t = progress(this.regroup, now);
      this.clustered = this.regroup.from + (this.regroup.to - this.regroup.from) * ease(t);
      if (t === 1) this.regroup = null;
    }
    const open = progress(this.opening, now);
    const c = this.clustered;
    const { x, y } = this.positions;
    // The galaxies unwind from their centres.
    const grow = easeOut(Math.min(1, open * 1.35));
    const [cos, sin] = [Math.cos((1 - grow) * -2.2), Math.sin((1 - grow) * -2.2)];
    for (let i = 0; i < x.length; i++) {
      x[i] = layout.free.x[i]! + (layout.clustered.x[i]! - layout.free.x[i]!) * c;
      y[i] = layout.free.y[i]! + (layout.clustered.y[i]! - layout.free.y[i]!) * c;
      if (grow === 1) continue;
      const g = layout.galaxies[graph.stars[i]!.galaxy]!;
      const [dx, dy] = [(x[i]! - g.x) * grow, (y[i]! - g.y) * grow];
      x[i] = g.x + dx * cos - dy * sin;
      y[i] = g.y + dx * sin + dy * cos;
    }
    if (open === 1) this.opening = null;
    return !!(this.flight || this.regroup || this.opening);
  }

  private paint(now: number) {
    const { ctx, width, height, camera, palette } = this;
    const { graph, layout, kinds, captions } = this.options;
    const pictureCtx = this.picture.getContext('2d', { alpha: false });
    if (!ctx || !pictureCtx) return;
    const size = { width, height };
    const open = progress(this.opening, now);
    const scene: Scene = { graph, layout, positions: this.positions, clustered: this.clustered, kinds, captions, lines: clamp((open - 0.45) / 0.55, 0, 1), pixelRatio: this.ratio };
    const reuse = this.stale === 'camera' && this.cost > SLOW_FRAME_MS && now - this.pictureTime < Math.max(150, 3 * this.cost);
    const start = performance.now();
    const redrawn = this.stale !== 'no' && !reuse;
    if (redrawn) {
      pictureCtx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
      drawBase(pictureCtx, scene, camera, size, palette);
      this.stale = 'no';
      this.pictureCamera = camera;
    }
    clearTimeout(this.settle);
    if (reuse) this.settle = setTimeout(() => this.redraw(), 160); // sharp again once the camera rests
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = palette.background;
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = 1 - (1 - DIMMED) * this.strength;
    // Where the picture belongs if the camera has moved since.
    const zoom = camera.scale / this.pictureCamera.scale;
    ctx.drawImage(
      this.picture,
      width / 2 + (this.pictureCamera.x - camera.x) * camera.scale - (width / 2) * zoom,
      height / 2 + (this.pictureCamera.y - camera.y) * camera.scale - (height / 2) * zoom,
      width * zoom,
      height * zoom,
    );
    if (redrawn) {
      this.pictureTime = performance.now();
      this.cost = this.pictureTime - start;
    }
    ctx.globalAlpha = 1;
    if (this.lit >= 0 && this.strength > 0) {
      drawHighlight(ctx, scene, camera, size, palette, { star: this.lit, strength: this.strength, time: this.still ? null : now });
    }
  }

  // ------------------------------------------------------------ input

  private starAt(x: number, y: number): number {
    const { scale } = this.camera;
    return nearestStar(this.positions, this.camera.x + (x - this.width / 2) / scale, this.camera.y + (y - this.height / 2) / scale, HOVER_REACH / scale);
  }

  private hover(star: number) {
    if (star === this.hovered) return;
    this.hovered = star;
    this.canvas.style.cursor = star >= 0 ? 'pointer' : '';
    this.callbacks.onHover(star < 0 ? null : this.hoverOf(star, this.screen(star)));
    this.invalidate();
  }

  private hoverOf(star: number, at: { x: number; y: number }): Hover {
    const { x } = this.targetPositions();
    const others = relationsOf(this.options.graph, star).reduce((sum, r) => sum + Math.sign(x[r.star]! - x[star]!), 0);
    const roomLeft = at.x > CARD_WIDTH;
    const roomRight = at.x < this.width - CARD_WIDTH;
    const right = roomRight && (!roomLeft || others < 0 || (others === 0 && at.x < this.width / 2));
    return { star, ...at, side: right ? 'right' : 'left' };
  }

  private screen(star: number, positions = this.positions, camera = this.camera) {
    return {
      x: (positions.x[star]! - camera.x) * camera.scale + this.width / 2,
      y: (positions.y[star]! - camera.y) * camera.scale + this.height / 2,
    };
  }

  private readonly onDown = (e: PointerEvent) => {
    this.canvas.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (this.pointers.size === 1) this.pressed = { x: e.offsetX, y: e.offsetY, moved: false };
    else if (this.pressed) this.pressed.moved = true;
  };

  private readonly onMove = (e: PointerEvent) => {
    const last = this.pointers.get(e.pointerId);
    const at = { x: e.offsetX, y: e.offsetY };
    if (!last) {
      if (!this.flight && !this.opening) this.hover(this.starAt(at.x, at.y));
      return;
    }
    if (this.pressed && Math.hypot(at.x - this.pressed.x, at.y - this.pressed.y) > CLICK_REACH) this.pressed.moved = true;
    if (!this.pressed?.moved) return;
    this.hover(-1);
    this.flight = null;
    const spread = () => {
      const [a, b] = [...this.pointers.values()];
      return a && b ? { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
    };
    const before = spread();
    this.pointers.set(e.pointerId, at);
    const after = spread();
    const { x, y, scale } = this.camera;
    if (before && after) {
      const next = clamp((scale * after.d) / Math.max(1, before.d), MIN_SCALE, MAX_SCALE);
      const [bx, by] = [before.x - this.width / 2, before.y - this.height / 2];
      const [ax, ay] = [after.x - this.width / 2, after.y - this.height / 2];
      this.camera = { x: x + bx / scale - ax / next, y: y + by / scale - ay / next, scale: next };
    } else {
      this.camera = { x: x - (at.x - last.x) / scale, y: y - (at.y - last.y) / scale, scale };
    }
    this.redraw('camera');
  };

  private readonly onUp = (e: PointerEvent) => {
    this.pointers.delete(e.pointerId);
    if (this.pointers.size > 0) return;
    const click = this.pressed && !this.pressed.moved && e.type === 'pointerup';
    this.pressed = null;
    if (!click || !this.options) return;
    const star = this.starAt(e.offsetX, e.offsetY);
    this.callbacks.onPick(star < 0 ? null : star);
  };

  private readonly onWheel = (e: WheelEvent) => {
    e.preventDefault();
    this.hover(-1);
    const lines = e.deltaMode === 1 ? 16 : 1;
    const { x, y, scale } = this.camera;
    const next = clamp(scale * Math.exp(-clamp(e.deltaY * lines, -240, 240) * (e.ctrlKey ? 0.01 : 0.0016)), MIN_SCALE, MAX_SCALE);
    const [dx, dy] = [e.offsetX - this.width / 2, e.offsetY - this.height / 2];
    this.flight = null;
    this.camera = { x: x + dx / scale - dx / next, y: y + dy / scale - dy / next, scale: next };
    this.redraw('camera');
  };

  private readonly onKey = (e: KeyboardEvent) => {
    const arrows: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
    const arrow = arrows[e.key];
    const current = this.hovered >= 0 ? this.hovered : this.pinned;
    if (e.ctrlKey || e.metaKey || e.altKey || !this.options?.graph.stars.length) return;
    if (arrow) {
      const positions = this.targetPositions();
      const next = current >= 0 ? starInDirection(positions, current, ...arrow) : nearestStar(positions, this.camera.x, this.camera.y, Infinity);
      const { x, y } = this.screen(next, positions);
      const inside = x > 40 && x < this.width - 40 && y > 40 && y < this.height - 40;
      if (!inside) this.flyTo({ ...this.camera, x: positions.x[next]!, y: positions.y[next]! });
      this.hovered = next;
      const camera = this.flight?.to ?? this.camera;
      this.callbacks.onHover(this.hoverOf(next, this.screen(next, positions, camera)));
      this.invalidate();
    } else if (e.key === 'Enter' && current >= 0) this.callbacks.onPick(current);
    else if (e.key === 'Escape') {
      this.hover(-1);
      this.callbacks.onPick(null);
    } else if (e.key === '+' || e.key === '=') this.zoom(1.4);
    else if (e.key === '-') this.zoom(1 / 1.4);
    else if (e.key === '0') this.fit();
    else return;
    e.preventDefault();
  };
}
