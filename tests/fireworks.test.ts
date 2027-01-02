/** Where the rockets go, worked out without a browser. From Kakuro. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { MIN_CLIMB, plan, stage } from '../web/fireworks.ts';

const PALETTE = ['#ff7a5c', '#ffc857', '#6ec6ff'];

/** As much of an element as the show needs to measure the panel it stands on. */
const panel = (left: number, top: number, width: number, height: number) =>
  ({
    getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }),
  }) as unknown as Element;

const SCREENS = [
  { name: 'a phone, with the panel at the bottom', width: 375, height: 667, above: panel(16, 447, 343, 204) },
  { name: 'a desktop, with the panel in the middle', width: 1280, height: 800, above: panel(384, 308, 512, 184) },
  { name: 'a laptop, with the panel beside the board', width: 1366, height: 650, above: panel(227, 172, 264, 307) },
  { name: 'a desktop without a panel', width: 1280, height: 800, above: null },
];

test('every rocket climbs at least 30 degrees and bursts on the screen', () => {
  for (const { name, width, height, above } of SCREENS) {
    const scene = stage(width, height, { above });
    for (let show = 0; show < 300; show++) {
      for (const { fromX, fromY, toX, toY } of plan(scene, PALETTE)) {
        assert.ok(fromY > toY, `${name}: a rocket went down`);
        assert.ok(Math.atan2(fromY - toY, Math.abs(toX - fromX)) >= MIN_CLIMB - 1e-9, `${name}: a rocket climbed too flat`);
        assert.ok(toX >= 0 && toX <= width, `${name}: a burst left the screen`);
      }
    }
  }
});

test('the dojo stands in the middle of the panel, wherever that is, and is no wider', () => {
  for (const { name, width, height, above } of SCREENS) {
    if (!above) continue;
    const { left, right, top } = above.getBoundingClientRect();
    const { dojo } = stage(width, height, { above });
    assert.ok(dojo, `${name}: no dojo`);
    assert.equal(dojo.cx, (left + right) / 2, `${name}: beside the panel`);
    assert.equal(dojo.base, top, `${name}: not on the panel`);
    assert.ok(dojo.w < right - left, `${name}: wider than the panel`);
  }
});

test('the rockets lean to both sides, and differently in each show', () => {
  const scene = stage(375, 667, { above: SCREENS[0].above });
  const shows = Array.from({ length: 50 }, () => plan(scene, PALETTE).map(({ fromX, toX }) => toX - fromX));
  assert.ok(shows.flat().some((lean) => lean < -1) && shows.flat().some((lean) => lean > 1));
  assert.ok(new Set(shows.map(([first]) => Math.round(first / 10))).size > 5);
});
