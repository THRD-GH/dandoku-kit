import assert from 'node:assert/strict';
import test from 'node:test';
import { Steps } from '../web/steps.ts';
import type { Board } from '../web/steps.ts';

const empty = (cells: number): Board => ({ values: new Array<number>(cells).fill(0), marks: new Array<number>(cells).fill(0) });
const copy = ({ values, marks }: Board): Board => ({ values: [...values], marks: [...marks] });

test('undo goes back to the beginning, and redo to the end, also after the game was stored', () => {
  const board = empty(81);
  const steps = new Steps(board, 9);
  const seen = [copy(board)];
  for (let n = 1; n <= 700; n++) {
    const cell = (n * 7) % 81;
    const changed = steps.take(() => {
      // Every tenth step is about all the cells, and gives the board a new list of marks.
      if (n % 10 === 0) board.marks = board.marks.map((marks, i) => (marks + i + n) % 512);
      else board.values[cell] = 1 + ((board.values[cell] + (n % 8)) % 9);
    });
    assert.equal(changed, true);
    seen.push(copy(board));
  }
  for (let n = 699; n >= 600; n--) assert.ok(steps.undo());
  assert.deepEqual(board, seen[600]);

  const again = copy(board);
  const later = new Steps(again, 9, JSON.parse(JSON.stringify(steps.stored)));
  for (let n = 599; n >= 0; n--) {
    assert.ok(later.undo());
    assert.deepEqual(again, seen[n], `back to step ${n}`);
  }
  assert.deepEqual([later.canUndo, later.undo(), later.canRedo], [false, null, true]);
  for (let n = 1; n <= 700; n++) {
    assert.ok(later.redo());
    assert.deepEqual(again, seen[n], `on to step ${n}`);
  }
  assert.deepEqual([later.canRedo, later.redo(), later.canUndo], [false, null, true]);
});

test('one undo takes back all that a press has done, and names the cells', () => {
  const board = empty(16);
  board.marks[1] = board.marks[2] = 5;
  const before = copy(board);
  const steps = new Steps(board, 4);
  steps.take(() => {
    board.values[0] = 3;
    board.marks[1] = board.marks[2] = 1;
  });
  const after = copy(board);
  assert.deepEqual(steps.undo(), [0, 1, 2]);
  assert.deepEqual(board, before);
  assert.deepEqual(steps.redo(), [0, 1, 2]);
  assert.deepEqual(board, after);
});

test('a press that changes nothing is no step, and only a real one forgets what was taken back', () => {
  const board = empty(16);
  const steps = new Steps(board, 4);
  assert.deepEqual([steps.canUndo, steps.canRedo, steps.take(() => {}), steps.canUndo], [false, false, false, false]);
  steps.take(() => void (board.values[3] = 2));
  steps.take(() => void (board.values[3] = 4));
  steps.undo();
  steps.take(() => void (board.values[3] = 2));
  assert.deepEqual([board.values[3], steps.canRedo], [2, true], 'it was 2 already');
  steps.take(() => void (board.marks[5] = 6));
  assert.deepEqual([steps.canRedo, steps.redo()], [false, null]);
  assert.deepEqual([steps.undo(), steps.undo(), steps.undo()], [[5], [3], null]);
  assert.deepEqual(board, empty(16));
});

test('how many steps lead back to before a mistake, with the board left as it is', () => {
  const board = empty(4);
  const solution = [1, 2, 3, 4];
  const steps = new Steps(board, 4);
  const write = (cell: number, digit: number) => steps.take(() => void (board.values[cell] = digit));
  write(0, 1);
  assert.equal(steps.sinceWrong(solution), 0, 'nothing is wrong');
  write(1, 4);
  write(2, 3);
  write(3, 2);
  // The first mistake is mended, the second is still there.
  write(1, 2);
  assert.deepEqual([steps.sinceWrong(solution), board.values, steps.canRedo], [4, [1, 2, 3, 2], false]);
  write(3, 4);
  assert.equal(steps.sinceWrong(solution), 0);
  // One that was there before the first step cannot be reached.
  const old = { values: [0, 1, 0, 0], marks: [0, 0, 0, 0] };
  const fresh = new Steps(old, 4);
  fresh.take(() => void (old.values[2] = 3));
  assert.deepEqual([fresh.sinceWrong(solution), old.values, fresh.canUndo], [0, [0, 1, 3, 0], true]);
});

test('only what a step has changed is stored', () => {
  const board = empty(400);
  const steps = new Steps(board, 9);
  for (let cell = 0; cell < 400; cell++) steps.take(() => void (board.values[cell] = 9));
  assert.deepEqual(steps.stored.past.slice(-2), [[398, 0, 0], [399, 0, 0]]);
  assert.ok(JSON.stringify(steps.stored).length < 5000);
});

test('steps that cannot be right are left out, and a game that was stored without any has none', () => {
  const board = empty(16);
  const good = [[0, 1, 0, 15, 0, 15], [3, 4, 0]];
  assert.equal(new Steps(board, 4, { past: good }).canUndo, true);
  for (const wrong of [[16, 0, 0], [0, 5, 0], [0, 0, 16], [-1, 0, 0], [0, 1], [0, 1.5, 0], [0, null, 0], 'x', null]) {
    const steps = new Steps(board, 4, { past: [...good, wrong], future: good } as never);
    assert.deepEqual([steps.canUndo, steps.canRedo], [false, true], JSON.stringify(wrong));
  }
  for (const wrong of [undefined, null, 'x', 7, {}]) assert.equal(new Steps(board, 4, { past: wrong } as never).canUndo, false);
  assert.deepEqual(new Steps(board, 4).stored, { past: [], future: [] });
});
