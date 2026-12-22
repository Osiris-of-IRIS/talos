/**
 * Draws the starchart on a 2D canvas (ADR-0075 §4). `drawBase` paints everything that stays the same until the
 * camera moves; `drawHighlight` paints one star with its relationships on top of it. Stars and nebulae are
 * pre-rendered sprites; lines of one colour share a few strokes. No state but the sprite cache.
 * Decision IDs: ADR-0075, ADR-0010, ADR-0020.
 */
import { LINK_KINDS, MAPPING_KINDS, relationsOf, type EdgeKind, type StarGraph } from './graph';
import { SPIRAL_ARMS, SPIRAL_TWIST, type Disc, type Positions, type StarLayout } from './layout';
import { DASHED, withAlpha, type Palette } from './palette';

export interface Camera {
  /** The point of the chart in the middle of the canvas. */
  x: number;
  y: number;
  scale: number;
}
export interface Scene {
  graph: StarGraph;
  layout: StarLayout;
  /** Where the stars are now, maybe on the way between two arrangements. */
  positions: Positions;
  /** 1: clusters shown, 0: free galaxies. */
  clustered: number;
  /** Shown relationships. */
  kinds: ReadonlySet<EdgeKind>;
  /** Fades the lines in when the chart opens. */
  lines: number;
  /** Under each galaxy's name. */
  captions: readonly string[];
  /** Canvas pixels per CSS pixel: how sharp the stars have to be. */
  pixelRatio: number;
}
/** `none`: transparent, for a picture on a slide. */
export type Sky = 'theme' | 'black' | 'none';
export interface Size {
  width: number;
  height: number;
}

const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const TAU = Math.PI * 2;
/** From this scale on, stars carry their names. */
const NAME_SCALE = 1.9;
const MAX_NAMES = 160;
/** Lines per stroke: overlapping strokes add up, so dense bundles glow. */
const LINES_PER_STROKE = 24;

/** A repeatable number in [0, 1) for an index. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

// ---------------------------------------------------------------- sprites

type SpriteKind = 'star' | 'bright' | 'hollow' | 'cloud';
const sprites = new Map<string, HTMLCanvasElement>();
/** Shrinking a large sprite thousands of times is the most expensive part of a frame: keep it in several sizes. */
const SPRITE_SIZES = [16, 32, 64, 128, 256];

/** `pixels`: its width on the canvas. */
function sprite(kind: SpriteKind, color: string, palette: Palette, pixels: number): HTMLCanvasElement {
  const resolution = kind === 'cloud' ? 128 : (SPRITE_SIZES.find((s) => s >= pixels) ?? 256);
  const key = `${kind}|${color}|${palette.star}|${palette.background}|${resolution}`;
  const known = sprites.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = resolution;
  const ctx = canvas.getContext('2d');
  if (ctx) paintSprite(ctx, resolution, kind, color, palette);
  sprites.set(key, canvas);
  return canvas;
}

/** By night a star is bright and its glow has the colour; on marble the star of a practice has it itself (ADR-0080). */
export const coreColor = (tint: string, palette: Palette) => (!palette.dark && Object.values(palette.practices).includes(tint) ? tint : palette.star);

function paintSprite(ctx: CanvasRenderingContext2D, resolution: number, kind: SpriteKind, color: string, palette: Palette) {
  const c = resolution / 2;
  const fade = (stops: [number, string, number][]) => {
    for (const [radius, fill, alpha] of stops) {
      const gradient = ctx.createRadialGradient(c, c, 0, c, c, radius * c);
      gradient.addColorStop(0, fill);
      gradient.addColorStop(1, withAlpha(fill, 0));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, resolution, resolution);
    }
    ctx.globalAlpha = 1;
  };
  if (kind === 'cloud') {
    fade([[1, color, 0.55], [0.6, color, 0.45]]);
    return;
  }
  // The body of a star has a quarter of the sprite's radius; the rest is glow.
  const body = c / 4;
  fade(palette.dark ? [[1, color, 0.5], [0.55, color, 0.6]] : [[0.75, color, 0.3]]);
  if (kind === 'bright') {
    ctx.fillStyle = palette.dark ? palette.star : color;
    ctx.globalAlpha = palette.dark ? 0.8 : 0.7;
    for (const turn of [0, Math.PI / 2]) {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.moveTo(-c * 0.92, 0);
      ctx.quadraticCurveTo(0, 0, 0, -body * 0.55);
      ctx.quadraticCurveTo(0, 0, c * 0.92, 0);
      ctx.quadraticCurveTo(0, 0, 0, body * 0.55);
      ctx.quadraticCurveTo(0, 0, -c * 0.92, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  ctx.beginPath();
  ctx.arc(c, c, body, 0, TAU);
  if (kind === 'hollow') {
    ctx.fillStyle = palette.background;
    ctx.fill();
    ctx.lineWidth = body * 0.5;
    ctx.strokeStyle = palette.dark ? palette.star : palette.text;
    ctx.stroke();
  } else {
    ctx.fillStyle = coreColor(color, palette);
    ctx.fill();
  }
}

// ---------------------------------------------------------------- geometry

const toScreen = (camera: Camera, size: Size) => ({
  x: (wx: number) => (wx - camera.x) * camera.scale + size.width / 2,
  y: (wy: number) => (wy - camera.y) * camera.scale + size.height / 2,
});

/** Radius of a star on screen: grows with its relationships, slower than the zoom. */
export const starRadius = (graph: StarGraph, star: number, scale: number) =>
  Math.min(15, (1.9 + 0.62 * Math.log2(1 + graph.edgesOf[star]!.length)) * Math.pow(scale, 0.62));

type Curve = [number, number, number, number, number, number, number, number];

/** A line as a cubic curve in chart coordinates. Lines between two galaxies meet halfway like a river. */
function curveOf(scene: Scene, edge: number): Curve {
  const { graph, layout, positions } = scene;
  const { a, b } = graph.edges[edge]!;
  const [ax, ay, bx, by] = [positions.x[a]!, positions.y[a]!, positions.x[b]!, positions.y[b]!];
  const [ga, gb] = [graph.stars[a]!.galaxy, graph.stars[b]!.galaxy];
  if (ga === gb) {
    const bend = 0.2;
    const [ox, oy] = [(ay - by) * bend, (bx - ax) * bend];
    return [ax, ay, ax + (bx - ax) * 0.3 + ox, ay + (by - ay) * 0.3 + oy, ax + (bx - ax) * 0.7 + ox, ay + (by - ay) * 0.7 + oy, bx, by];
  }
  const [from, to] = [layout.galaxies[ga]!, layout.galaxies[gb]!];
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const [ux, uy] = [(to.x - from.x) / distance, (to.y - from.y) / distance];
  const middle = (from.r + (distance - to.r)) / 2;
  const spread = (noise(edge) - 0.5) * Math.min(from.r, to.r) * 0.5;
  const mx = from.x + ux * middle - uy * spread;
  const my = from.y + uy * middle + ux * spread;
  const pull = 0.68;
  return [ax, ay, ax + (mx - ax) * pull, ay + (my - ay) * pull, bx + (mx - bx) * pull, by + (my - by) * pull, bx, by];
}

function pointOn(c: Curve, t: number): [number, number] {
  const u = 1 - t;
  const [p, q, r, s] = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return [p * c[0] + q * c[2] + r * c[4] + s * c[6], p * c[1] + q * c[3] + r * c[5] + s * c[7]];
}

// ---------------------------------------------------------------- text

/** Keeps labels from covering each other: the first one wins. */
class Labels {
  private readonly boxes: [number, number, number, number][] = [];
  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private readonly palette: Palette,
    private readonly size: Size,
  ) {}

  draw(text: string, x: number, y: number, font: string, color: string, options: { alpha?: number; force?: boolean; align?: CanvasTextAlign; height?: number } = {}): boolean {
    const { ctx } = this;
    const { alpha = 1, force = false, align = 'center', height = 14 } = options;
    ctx.font = font;
    const w = ctx.measureText(text).width;
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    const box: [number, number, number, number] = [left - 3, y - height / 2 - 1, left + w + 3, y + height / 2 + 1];
    if (box[2] < 0 || box[0] > this.size.width || box[3] < 0 || box[1] > this.size.height) return false;
    if (!force && this.boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) return false;
    this.boxes.push(box);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = this.palette.background;
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeText(text, x, y);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.globalAlpha = 1;
    return true;
  }
}

const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

// ---------------------------------------------------------------- the chart

function drawSky(ctx: CanvasRenderingContext2D, camera: Camera, { width, height }: Size, palette: Palette, sky: Sky) {
  if (sky === 'none') return;
  ctx.globalAlpha = 1;
  ctx.fillStyle = sky === 'black' ? '#000000' : palette.background;
  ctx.fillRect(0, 0, width, height);
  if (sky === 'theme') {
    const gradient = ctx.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, Math.hypot(width, height) * 0.6);
    gradient.addColorStop(0, palette.glow);
    gradient.addColorStop(1, withAlpha(palette.glow, 0));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }
  // Distant dust moves a little with the camera: the sky gets depth.
  const count = Math.min(420, Math.round((width * height) / 3600));
  ctx.fillStyle = palette.dark ? palette.star : palette.bronze;
  for (let i = 0; i < count; i++) {
    const depth = 0.03 + 0.07 * noise(i + 0.3);
    const wrap = (v: number, max: number) => ((v % max) + max) % max;
    const x = wrap(noise(i) * width - camera.x * camera.scale * depth, width);
    const y = wrap(noise(i + 5000) * height - camera.y * camera.scale * depth, height);
    const s = 0.5 + 0.9 * noise(i + 9000);
    ctx.globalAlpha = (palette.dark ? 0.5 : 0.22) * (0.25 + 0.75 * noise(i + 7000));
    ctx.fillRect(x, y, s, s);
  }
  ctx.globalAlpha = 1;
}

/** The ring of an astrolabe around a galaxy: a tick every 5°, a long one every 30°. */
function drawRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, known: boolean, palette: Palette) {
  ctx.strokeStyle = palette.bronze;
  ctx.lineWidth = 1;
  ctx.globalAlpha = palette.dark ? 0.55 : 0.7;
  ctx.setLineDash(known ? [] : [3, 7]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.stroke();
  ctx.setLineDash([]);
  if (!known) return;
  ctx.globalAlpha *= 0.55;
  ctx.beginPath();
  ctx.arc(x, y, r + 9, 0, TAU);
  for (let i = 0; i < 72; i++) {
    const [c, s] = [Math.cos((i * TAU) / 72), Math.sin((i * TAU) / 72)];
    const end = r + (i % 6 === 0 ? 9 : 4);
    ctx.moveTo(x + c * r, y + s * r);
    ctx.lineTo(x + c * end, y + s * end);
  }
  ctx.stroke();
  // Meridians, as on an old celestial map.
  ctx.globalAlpha = palette.dark ? 0.06 : 0.13;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const [c, s] = [Math.cos((i * TAU) / 12), Math.sin((i * TAU) / 12)];
    ctx.moveTo(x - c * r, y - s * r);
    ctx.lineTo(x + c * r, y + s * r);
  }
  for (const part of [1 / 3, 2 / 3]) {
    ctx.moveTo(x + r * part, y);
    ctx.arc(x, y, r * part, 0, TAU);
  }
  ctx.stroke();
}

/** Half the width a galaxy's name and caption take, in CSS pixels; for the view that shows everything. */
export const LABEL_REACH = 235;

const visible = (x: number, y: number, r: number, size: Size) =>
  x + r > 0 && x - r < size.width && y + r > 0 && y - r < size.height;

function drawNebulae(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, size: Size, palette: Palette) {
  const at = toScreen(camera, size);
  const cloud = (disc: Disc, color: string, alpha: number) => {
    const [x, y, r] = [at.x(disc.x), at.y(disc.y), disc.r * camera.scale];
    if (alpha <= 0.004 || !visible(x, y, r, size)) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite('cloud', color, palette, 2 * r), x - r, y - r, 2 * r, 2 * r);
  };
  if (palette.dark) ctx.globalCompositeOperation = 'lighter';
  const strength = palette.dark ? 1 : 0.62;
  scene.layout.galaxies.forEach((g, i) => {
    cloud({ ...g, r: g.r * 1.5 }, palette.tints[1]!, 0.2 * strength);
    const free = scene.graph.galaxies[i]!.clusters.length > 0 ? 1 - scene.clustered : 1;
    cloud({ ...g, r: g.r * 0.5 }, palette.tints[0]!, 0.55 * strength * free);
    for (let k = 0; k < SPIRAL_ARMS * 9; k++) {
      const arm = k % SPIRAL_ARMS;
      const out = (Math.floor(k / SPIRAL_ARMS) + 1.2) / 10;
      const angle = SPIRAL_TWIST * out + (arm * TAU) / SPIRAL_ARMS;
      const reach = g.r * out * 0.95;
      cloud(
        { x: g.x + reach * Math.cos(angle), y: g.y + reach * Math.sin(angle), r: g.r * (0.2 + 0.12 * noise(k + i * 40)) },
        palette.tints[1 + (k % 3)]!,
        0.3 * strength * free,
      );
    }
  });
  scene.layout.clusters.forEach((c, i) => cloud({ ...c, r: c.r * 1.35 }, clusterTint(scene, i, palette), 0.42 * strength * scene.clustered));
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawLines(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, size: Size, palette: Palette) {
  const at = toScreen(camera, size);
  ctx.lineWidth = Math.min(1.8, 0.75 + 0.35 * camera.scale);
  for (const kind of [...MAPPING_KINDS, ...LINK_KINDS]) {
    if (!scene.kinds.has(kind)) continue;
    const edges = scene.graph.edges.flatMap((e, i) => (e.kind === kind ? [i] : []));
    // The more lines, the fainter each: a dense bundle keeps its colour instead of becoming a solid band.
    const crowd = Math.min(1, 9 / Math.sqrt(edges.length + 1));
    ctx.strokeStyle = palette.kinds[kind];
    ctx.globalAlpha = scene.lines * Math.max(0.16, 0.85 * crowd);
    ctx.setLineDash(DASHED.has(kind) ? [5, 5] : []);
    let inStroke = 0;
    ctx.beginPath();
    for (const e of edges) {
      const c = curveOf(scene, e);
      const xs = [at.x(c[0]), at.x(c[2]), at.x(c[4]), at.x(c[6])] as const;
      const ys = [at.y(c[1]), at.y(c[3]), at.y(c[5]), at.y(c[7])] as const;
      if (Math.max(...xs) < 0 || Math.min(...xs) > size.width || Math.max(...ys) < 0 || Math.min(...ys) > size.height) continue;
      ctx.moveTo(xs[0], ys[0]);
      ctx.bezierCurveTo(xs[1], ys[1], xs[2], ys[2], xs[3], ys[3]);
      if (++inStroke === LINES_PER_STROKE) {
        ctx.stroke();
        ctx.beginPath();
        inStroke = 0;
      }
    }
    if (inStroke > 0) ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

/** The soft colour of a star: its cluster's, or varied where there is none. */
/** A practice of the BSI has the colour of its type, any other cluster one of four (ADR-0080). */
export function clusterTint({ graph }: Pick<Scene, 'graph'>, cluster: number, palette: Palette): string {
  const focus = graph.clusters[cluster]?.focus;
  return focus ? palette.practices[focus] : palette.tints[cluster % 4]!;
}

const tintOf = (scene: Scene, star: number, palette: Palette) => {
  const { cluster } = scene.graph.stars[star]!;
  return cluster >= 0 ? clusterTint(scene, cluster, palette) : palette.tints[Math.floor(noise(star) * 4)]!;
};

function drawStar(ctx: CanvasRenderingContext2D, scene: Scene, star: number, x: number, y: number, r: number, palette: Palette) {
  const { graph } = scene;
  const kind: SpriteKind = !graph.stars[star]!.control ? 'hollow' : graph.edgesOf[star]!.length >= 6 ? 'bright' : 'star';
  ctx.drawImage(sprite(kind, tintOf(scene, star, palette), palette, 8 * r * scene.pixelRatio), x - 4 * r, y - 4 * r, 8 * r, 8 * r);
}

export function drawBase(ctx: CanvasRenderingContext2D, scene: Scene, camera: Camera, size: Size, palette: Palette, sky: Sky = 'theme'): void {
  const { graph, layout, positions } = scene;
  const at = toScreen(camera, size);
  const { scale } = camera;
  drawSky(ctx, camera, size, palette, sky);
  drawNebulae(ctx, scene, camera, size, palette);
  layout.galaxies.forEach((g, i) => {
    const r = g.r * scale + 12;
    if (visible(at.x(g.x), at.y(g.y), r + 12, size)) drawRing(ctx, at.x(g.x), at.y(g.y), r, graph.galaxies[i]!.kind !== 'unknown', palette);
  });
  drawLines(ctx, scene, camera, size, palette);

  const shown: number[] = [];
  ctx.globalAlpha = 1;
  for (let i = 0; i < graph.stars.length; i++) {
    const [x, y] = [at.x(positions.x[i]!), at.y(positions.y[i]!)];
    const r = starRadius(graph, i, scale);
    if (!visible(x, y, 4 * r, size)) continue;
    drawStar(ctx, scene, i, x, y, r, palette);
    shown.push(i);
  }

  const labels = new Labels(ctx, palette, size);
  layout.galaxies.forEach((g, i) => {
    const y = at.y(g.y) + g.r * scale + 12;
    const px = Math.max(13, Math.min(24, 15 + 7 * (scale - 0.4)));
    if ('letterSpacing' in ctx) ctx.letterSpacing = '2px';
    labels.draw(shorten(graph.galaxies[i]!.title, 60).toUpperCase(), at.x(g.x), y + 14 + px, `600 ${px}px ${FONT}`, palette.bronze, { force: true, height: px });
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    labels.draw(scene.captions[i] ?? '', at.x(g.x), y + 22 + 2 * px, `12px ${FONT}`, palette.muted, { force: true });
  });
  if (scene.clustered > 0.5) {
    const alpha = (scene.clustered - 0.5) * 2;
    layout.clusters
      .map((c, i) => ({ c, i }))
      .sort((a, b) => b.c.r - a.c.r)
      .forEach(({ c, i }) => {
        const { name, title } = graph.clusters[i]!;
        const r = c.r * scale;
        const long = r > 42;
        const short = name || shorten(title, 10);
        const text = long ? shorten(name && name !== title ? `${name} · ${title}` : title, Math.max(12, Math.round(r / 2.4))) : short;
        const px = Math.max(10, Math.min(16, r / 6 + 5));
        const [x, y] = [at.x(c.x), at.y(c.y)];
        const label = (what: string, ly: number) =>
          labels.draw(what, x, ly, `600 ${px}px ${FONT}`, palette.text, { alpha: alpha * 0.92, height: px });
        // The full name above the cluster, else the short one there or below it.
        if (!label(text, y - r + 2) && !label(short, y - r + 2)) label(short, y + r - 2);
      });
  }
  if (scale >= NAME_SCALE) {
    const alpha = Math.min(1, (scale - NAME_SCALE) * 2 + 0.4);
    shown
      .sort((a, b) => graph.edgesOf[b]!.length - graph.edgesOf[a]!.length || a - b)
      .slice(0, MAX_NAMES)
      .forEach((i) => {
        const { name, title } = graph.stars[i]!;
        const y = at.y(positions.y[i]!) + starRadius(graph, i, scale) + 9;
        const text = scale > 5 && title ? `${name} ${shorten(title, 34)}` : name;
        labels.draw(text, at.x(positions.x[i]!), y, `11px ${FONT}`, palette.text, { alpha, height: 12 });
      });
  }
}

/** One star with all its relationships, also those not shown as lines. `time` (ms) moves the light along them. */
export function drawHighlight(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  camera: Camera,
  size: Size,
  palette: Palette,
  { star, strength, time }: { star: number; strength: number; time: number | null },
): void {
  const { graph, positions } = scene;
  const at = toScreen(camera, size);
  const relations = relationsOf(graph, star);
  const edges = graph.edgesOf[star]!;
  ctx.lineCap = 'round';
  edges.forEach((e) => {
    const { kind } = graph.edges[e]!;
    const c = curveOf(scene, e);
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(at.x(c[0]), at.y(c[1]));
      ctx.bezierCurveTo(at.x(c[2]), at.y(c[3]), at.x(c[4]), at.y(c[5]), at.x(c[6]), at.y(c[7]));
      ctx.stroke();
    };
    ctx.strokeStyle = palette.kinds[kind];
    ctx.setLineDash([]);
    ctx.lineWidth = 7;
    ctx.globalAlpha = 0.16 * strength;
    path();
    ctx.setLineDash(DASHED.has(kind) ? [7, 6] : []);
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.95 * strength;
    path();
    if (time === null) return;
    // The light runs from the start of the relationship to its end.
    ctx.setLineDash([]);
    ctx.fillStyle = palette.dark ? palette.star : palette.kinds[kind];
    for (const offset of [0, 0.5]) {
      const t = (time / 2600 + offset + noise(e)) % 1;
      const [x, y] = pointOn(c, t);
      ctx.globalAlpha = Math.sin(t * Math.PI) * strength;
      ctx.beginPath();
      ctx.arc(at.x(x), at.y(y), 2.3, 0, TAU);
      ctx.fill();
    }
  });
  ctx.setLineDash([]);
  ctx.lineCap = 'butt';

  const labels = new Labels(ctx, palette, size);
  const mark = (i: number, color: string, own: boolean) => {
    const [x, y] = [at.x(positions.x[i]!), at.y(positions.y[i]!)];
    const r = starRadius(graph, i, camera.scale) * (own ? 1.7 : 1.35) + 1;
    ctx.globalAlpha = strength;
    drawStar(ctx, scene, i, x, y, r, palette);
    ctx.strokeStyle = color;
    ctx.lineWidth = own ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(x, y, r + (own ? 6 : 3.5), 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 1;
    return { x, y, r };
  };
  const others = new Map(relations.map((r) => [r.star, palette.kinds[r.edge.kind]]));
  others.delete(star);
  const own = mark(star, palette.bronze, true);
  labels.draw(graph.stars[star]!.name, own.x, own.y - own.r - 18, `700 15px ${FONT}`, palette.text, { alpha: strength, height: 17 });
  for (const [i, color] of others) {
    const { x, y, r } = mark(i, color, false);
    const name = (ly: number) => labels.draw(graph.stars[i]!.name, x, ly, `600 12px ${FONT}`, palette.text, { alpha: strength });
    if (!name(y - r - 12)) name(y + r + 12);
  }
}
