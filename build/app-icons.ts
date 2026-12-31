/**
 * The app icons of a game, for the home screen, the task bar and the tab. What is drawn on
 * them is up to the game, with boxes and lines. It is called by hand when that changes, and
 * the pictures are committed with the game.
 *
 * It needs nothing but Node. A picture is drawn three times as large as it will be and then
 * averaged down, which makes the edges smooth.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

/** Red, green, blue, and how much of it covers what is underneath. All from 0 to 255. */
export type Colour = [red: number, green: number, blue: number, cover: number];

/** Lines through points in a box of 1 by 1. With no font at hand, this is how a figure is drawn. */
export type Strokes = [x: number, y: number][][];

/** The figures that a game has needed so far. It can bring its own. */
export const FIGURES = {
  1: [[[0.16, 0.24], [0.46, 0.04], [0.46, 0.96]]],
  5: [[[0.82, 0.05], [0.26, 0.05], [0.2, 0.42], [0.46, 0.34], [0.74, 0.44], [0.8, 0.68], [0.62, 0.9], [0.3, 0.94], [0.14, 0.84]]],
  7: [[[0.12, 0.06], [0.86, 0.06], [0.42, 0.96]]],
} satisfies Record<string, Strokes>;

/** What an icon is drawn on. All lengths are in its own points, of which it has `side` each way. */
export class Canvas {
  readonly side: number;
  readonly px: Uint8ClampedArray;

  constructor(side: number) {
    this.side = side;
    this.px = new Uint8ClampedArray(side * side * 4);
  }

  /** Lay a colour over one point. */
  blend(x: number, y: number, [r, g, b, a]: Colour): void {
    if (x < 0 || y < 0 || x >= this.side || y >= this.side || a <= 0) return;
    const i = (y * this.side + x) * 4;
    const src = a / 255;
    const dst = (this.px[i + 3] / 255) * (1 - src);
    const out = src + dst;
    this.px[i] = (r * src + this.px[i] * dst) / out;
    this.px[i + 1] = (g * src + this.px[i + 1] * dst) / out;
    this.px[i + 2] = (b * src + this.px[i + 2] * dst) / out;
    this.px[i + 3] = out * 255;
  }

  rect(x: number, y: number, w: number, h: number, colour: Colour): void {
    for (let yy = Math.floor(y); yy < Math.ceil(y + h); yy++) {
      for (let xx = Math.floor(x); xx < Math.ceil(x + w); xx++) this.blend(xx, yy, colour);
    }
  }

  /** A box with round corners. */
  roundedRect(x: number, y: number, w: number, h: number, r: number, colour: Colour): void {
    for (let yy = Math.floor(y); yy < Math.ceil(y + h); yy++) {
      for (let xx = Math.floor(x); xx < Math.ceil(x + w); xx++) {
        const dx = Math.max(x + r - xx - 0.5, 0, xx + 0.5 - (x + w - r));
        const dy = Math.max(y + r - yy - 0.5, 0, yy + 0.5 - (y + h - r));
        if (dx * dx + dy * dy <= r * r) this.blend(xx, yy, colour);
      }
    }
  }

  /** The heavy frame around a square, with its corner at x and y. The line runs along the middle of the edge. */
  frame(x: number, y: number, side: number, thickness: number, colour: Colour): void {
    const [left, top, long] = [x - thickness / 2, y - thickness / 2, side + thickness];
    this.rect(left, top, long, thickness, colour);
    this.rect(left, top + side, long, thickness, colour);
    this.rect(left, top, thickness, long, colour);
    this.rect(left + side, top, thickness, long, colour);
  }

  /** A line with round ends. */
  line(x1: number, y1: number, x2: number, y2: number, thickness: number, colour: Colour): void {
    const r = thickness / 2;
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = dx * dx + dy * dy;
    for (let y = Math.floor(Math.min(y1, y2) - r); y <= Math.ceil(Math.max(y1, y2) + r); y++) {
      for (let x = Math.floor(Math.min(x1, x2) - r); x <= Math.ceil(Math.max(x1, x2) + r); x++) {
        // How far the point is from the nearest one on the line.
        const px = x + 0.5 - x1;
        const py = y + 0.5 - y1;
        const t = length === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / length));
        const ox = px - t * dx;
        const oy = py - t * dy;
        if (ox * ox + oy * oy <= r * r) this.blend(x, y, colour);
      }
    }
  }

  /** A figure in a box, such as `FIGURES[7]` or a game's own. */
  strokes(figure: Strokes, x: number, y: number, w: number, h: number, thickness: number, colour: Colour): void {
    for (const points of figure) {
      for (let i = 1; i < points.length; i++) {
        const [[fromX, fromY], [toX, toY]] = [points[i - 1], points[i]];
        this.line(x + fromX * w, y + fromY * h, x + toX * w, y + toY * h, thickness, colour);
      }
    }
  }
}

export interface Artwork {
  background: Colour;
  /** Draws the rest. `side` is the width of the canvas, and `margin` what stays empty along each edge. */
  draw: (canvas: Canvas, side: number, margin: number) => void;
}

/** Three points in each direction for one of the picture. */
const TIMES = 3;

/** One picture, as a PNG. `margin` is a share of its width. */
export function appIcon({ background, draw }: Artwork, size: number, margin = 0.14, rounded = true): Buffer {
  const side = size * TIMES;
  const canvas = new Canvas(side);
  if (rounded) canvas.roundedRect(0, 0, side, side, side * 0.22, background);
  else canvas.rect(0, 0, side, side, background);
  draw(canvas, side, side * margin);

  // Every line of a PNG begins with a byte that says how it is packed. 0 is as it is.
  const points = new Uint8ClampedArray((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      for (let part = 0; part < 4; part++) {
        let sum = 0;
        for (let i = 0; i < TIMES * TIMES; i++) {
          const from = (y * TIMES + Math.floor(i / TIMES)) * side + x * TIMES + (i % TIMES);
          sum += canvas.px[from * 4 + part];
        }
        points[y * (size * 4 + 1) + 1 + x * 4 + part] = sum / (TIMES * TIMES);
      }
    }
  }

  const chunk = (type: string, data: Uint8Array): Buffer => {
    const out = Buffer.alloc(data.length + 12);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, 'ascii');
    out.set(data, 8);
    out.writeUInt32BE(crc32(out.subarray(4, -4)), data.length + 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  // 8 bits for each colour, and four of them with the cover.
  head.set([8, 6], 8);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(points, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Write the four that a game's index.html and manifest.webmanifest name. */
export function writeAppIcons(art: Artwork, folder = join('public', 'icons')): void {
  mkdirSync(folder, { recursive: true });
  const write = (name: string, png: Buffer): void => {
    writeFileSync(join(folder, name), png);
    console.log(`${name}: ${(png.length / 1024).toFixed(1)} kB`);
  };
  write('icon-192.png', appIcon(art, 192));
  write('icon-512.png', appIcon(art, 512));
  // Android cuts this one to a circle or whatever else the phone uses, so what is drawn stays well inside.
  write('icon-maskable-512.png', appIcon(art, 512, 0.26, false));
  // An iPhone rounds the corners itself.
  write('apple-touch-icon.png', appIcon(art, 180, 0.12, false));
}
