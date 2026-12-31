import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { crc32, inflateSync } from 'node:zlib';
import { appIcon, FIGURES, writeAppIcons } from '../build/app-icons.ts';
import type { Artwork, Colour } from '../build/app-icons.ts';

const PAPER: Colour = [250, 246, 236, 255];
const INK: Colour = [20, 20, 20, 255];
const NOTHING = [0, 0, 0, 0];

/** A PNG taken apart: how wide and high it is, and the colour of a point. */
function read(png: Buffer) {
  assert.equal(png.toString('latin1', 0, 8), '\x89PNG\r\n\x1a\n');
  const parts: Record<string, Buffer> = {};
  for (let at = 8; at < png.length; ) {
    const end = at + 8 + png.readUInt32BE(at);
    const part = png.subarray(at + 4, end);
    assert.equal(png.readUInt32BE(end), crc32(part), 'its checksum is right');
    parts[part.toString('latin1', 0, 4)] = part.subarray(4);
    at = end + 4;
  }
  assert.deepEqual(Object.keys(parts), ['IHDR', 'IDAT', 'IEND']);
  const [wide, high] = [parts.IHDR.readUInt32BE(0), parts.IHDR.readUInt32BE(4)];
  const points = inflateSync(parts.IDAT);
  assert.equal(points.length, (wide * 4 + 1) * high);
  return { wide, high, at: (x: number, y: number) => [...points.subarray(y * (wide * 4 + 1) + 1 + x * 4).subarray(0, 4)] };
}

test('the four icons a game names, each in its size', () => {
  const folder = mkdtempSync(join(tmpdir(), 'dandoku-kit-icons-'));
  const say = console.log;
  console.log = () => {};
  try {
    writeAppIcons({ background: PAPER, draw: (canvas, side, margin) => canvas.rect(margin, margin, side - margin * 2, side - margin * 2, INK) }, folder);
    const found = readdirSync(folder).sort().map((name) => {
      const { wide, high, at } = read(readFileSync(join(folder, name)));
      const middle = wide / 2;
      assert.deepEqual([at(middle, middle), at(middle, 2)], [INK, PAPER]);
      /** How much of the width is empty in front of what is drawn. */
      const margin = Array.from({ length: wide }, (_, x) => at(x, middle)).findIndex(([red]) => red === INK[0]) / wide;
      return `${name} ${wide}x${high}, ${margin.toFixed(2)} empty, ${at(0, 0)[3] === 0 ? 'round' : 'square'}`;
    });
    assert.deepEqual(found, [
      'apple-touch-icon.png 180x180, 0.12 empty, square',
      'icon-192.png 192x192, 0.14 empty, round',
      'icon-512.png 512x512, 0.14 empty, round',
      'icon-maskable-512.png 512x512, 0.26 empty, square',
    ]);
  } finally {
    console.log = say;
    rmSync(folder, { recursive: true, force: true });
  }
});

test('what is drawn stands where it was put, with smooth edges', () => {
  const art: Artwork = {
    background: PAPER,
    draw(canvas, side) {
      const part = side / 48;
      // A frame, a wash that lets half of the paper through, a slanted line, and a figure.
      canvas.frame(8 * part, 8 * part, 32 * part, 2 * part, INK);
      canvas.rect(10 * part, 10 * part, 10 * part, 10 * part, [0, 0, 255, 128]);
      canvas.line(24 * part, 12 * part, 36 * part, 24 * part, 3 * part, INK);
      canvas.strokes(FIGURES[1], 12 * part, 24 * part, 8 * part, 12 * part, 2 * part, INK);
    },
  };
  const { at } = read(appIcon(art, 48));
  assert.deepEqual([at(0, 0), at(24, 2)], [NOTHING, PAPER], 'nothing in the corner, and paper along the edge');
  for (const [x, y] of [[7, 24], [8, 24], [39, 24], [40, 24], [24, 7], [24, 40], [7, 7]]) assert.deepEqual(at(x, y), INK, `the frame at ${x}, ${y}`);
  assert.deepEqual([at(6, 24), at(9, 24), at(41, 24)], [PAPER, PAPER, PAPER], 'and nothing beside it');
  const [red, , blue, cover] = at(14, 14);
  assert.ok(red > 115 && red < 135 && blue > 235 && cover === 255, `a wash on paper is ${at(14, 14)}`);
  // The middle of the line is ink, and beside it there are points that are partly covered.
  assert.deepEqual(at(30, 18), INK);
  const across = Array.from({ length: 10 }, (_, i) => at(26 + i, 18)[0]);
  assert.ok(across.some((shade) => shade > INK[0] + 20 && shade < PAPER[0] - 20), `its edge is ${across}`);
  // The upright of the 1.
  assert.deepEqual(at(15, 30), INK);
});
