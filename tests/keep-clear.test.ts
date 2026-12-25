import assert from 'node:assert/strict';
import test from 'node:test';
import { placeClear, type Box } from '../web/keep-clear.ts';

/** A phone, 390 by 844: the board from 100 down to 480, the buttons from 500 to 800. */
const area: Box = { left: 10, top: 10, right: 380, bottom: 834 };
const buttons: Box = { left: 0, top: 500, right: 390, bottom: 800 };
/** A cell in one of the nine rows of that board. */
const cell = (row: number): Box => ({ left: 100, top: 100 + row * 42, right: 142, bottom: 142 + row * 42 });
const panel = (height: number) => ({ left: 10, right: 380, height });
const place = (...asked: Parameters<typeof placeClear>): [top: number, height: number] => {
  const { top, height } = placeClear(...asked);
  return [top, height];
};

test('a panel lies on the buttons, not on the board', () => {
  assert.deepEqual(place([cell(0)], panel(260), area, buttons), [540, 260]);
  assert.deepEqual(place([cell(0)], panel(320), area, buttons), [500, 320], 'from where they begin, if it is taller than they are');
});

test('it goes to the top if it would lie on a cell it names down there', () => {
  assert.deepEqual(place([cell(8)], panel(420), area, buttons), [10, 420]);
});

test('it gets lower before it covers a cell, but no lower than a panel can be', () => {
  const [top, height] = place([cell(1), cell(8)], panel(420), area, buttons);
  assert.ok(height < 420 && height >= 170, `${height}`);
  assert.ok(top >= cell(8).bottom, `${top}`);
});

test('where every place covers something, it takes the one that covers least', () => {
  const low: Box = { left: 0, top: 10, right: 390, bottom: 300 };
  const spots = [0, 1, 2, 3].map((n) => ({ left: 100, top: 20 + n * 40, right: 140, bottom: 60 + n * 40 }));
  const [top, height] = place(spots, panel(200), low, { left: 0, top: 200, right: 390, bottom: 300 });
  const covered = (at: number): number => spots.filter((s) => s.top < at + height && s.bottom > at).length;
  assert.ok(covered(top) <= Math.min(covered(low.top), covered(low.bottom - height)));
});
