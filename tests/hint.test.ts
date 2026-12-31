import assert from 'node:assert/strict';
import test from 'node:test';
import { findHint, TOOLS, type Hint, type HintGeometry, type HintRule, type HintStep, type Mark } from '../web/hint.ts';

// ------------------------------------------------------------------ a 9 by 9 board

const NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
const UNITS = [
  ...NINE.map((r) => NINE.map((c) => r * 9 + c)),
  ...NINE.map((c) => NINE.map((r) => r * 9 + c)),
  ...NINE.map((b) => NINE.map((i) => Math.floor(b / 3) * 27 + (b % 3) * 3 + Math.floor(i / 3) * 9 + (i % 3))),
];
const CELLS = Array.from({ length: 81 }, (_, i) => i);
const PEERS = CELLS.map((c) => [...new Set(UNITS.filter((unit) => unit.includes(c)).flat())].filter((p) => p !== c));
const BOARD: HintGeometry = {
  units: UNITS,
  peers: PEERS,
  overlaps: UNITS.flatMap((one, a) =>
    UNITS.flatMap((other, b) => {
      const shared = one.filter((c) => other.includes(c));
      return a !== b && shared.length > 1 ? [{ a, b, shared }] : [];
    }),
  ),
  lines: [NINE, NINE.map((n) => n + 9)],
  order: [...NINE.map((n) => n + 18), ...NINE, ...NINE.map((n) => n + 9)],
};

const parse = (text: string): number[] => [...text].map(Number);
const digitsIn = ({ digits = 9 }: HintGeometry): number[] => Array.from({ length: digits }, (_, i) => i + 1);
/** The solutions of a board, no more of them than asked for. */
function solutions(board: number[], geom: HintGeometry, most: number): number[][] {
  const open = (c: number): number[] => digitsIn(geom).filter((d) => geom.peers[c].every((p) => board[p] !== d));
  const empty = board.flatMap((d, c) => (d === 0 ? [{ c, can: open(c) }] : [])).sort((a, b) => a.can.length - b.can.length)[0];
  if (!empty) return [board];
  const found: number[][] = [];
  for (const d of empty.can) {
    if (found.length < most) found.push(...solutions(board.map((v, i) => (i === empty.c ? d : v)), geom, most - found.length));
  }
  return found;
}
const solve = (board: number[]): number[] => solutions(board, BOARD, 1)[0];

/** Singles, then locked candidates and pairs, then an X-wing and a swordfish. */
const PUZZLES = [
  '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
  '785000003000004008090050000500010490000508000003000006000060130400200000100000604',
  '007050003802000010360000500400006800700204001006900004009000057070000109000060000',
  '100000569492056108056109240009640801064010000218035604040500016905061402621000005',
  '529410703006003002003200000052300076637050200190627530300069420200830600960742305',
];

// ------------------------------------------------- a step, looked at by itself

/** The digits still open, as a player sees them who has done these steps and no others. */
class View {
  open: Set<number>[];
  geom: HintGeometry;
  constructor(board: number[], geom: HintGeometry) {
    this.geom = geom;
    this.open = board.map((entry, c) => new Set(entry ? [entry] : digitsIn(geom).filter((d) => geom.peers[c].every((p) => board[p] !== d))));
  }
  can = (c: number, d: number): boolean => this.open[c].has(d);
  places = (unit: number, d: number): number[] => this.geom.units[unit].filter((c) => this.can(c, d));
  strike(marks: Mark[]): void {
    for (const [c, d] of marks) this.open[c].delete(d);
  }
}

const within = (some: number[], all: number[]): boolean => some.every((n) => all.includes(n));

/** Whether a step holds in this view, and what it rules out. */
function follow(step: HintStep<Cage>, view: View): Mark[] | null {
  const { units, clears, cells, digits } = step;
  const { units: groups, peers } = view.geom;
  const every = digitsIn(view.geom);
  const rest = (unit: number): number[] => groups[unit].filter((c) => !cells.includes(c));
  const settled = (): Mark[] => [...every.filter((d) => d !== digits[0]).map((d): Mark => [cells[0], d]), ...peers[cells[0]].map((p): Mark => [p, digits[0]])];
  switch (step.technique) {
    case 'hidden single':
      return view.places(units[0], digits[0]).join() === cells.join() ? settled() : null;
    case 'naked single':
      return [...view.open[cells[0]]].join() === digits.join() ? settled() : null;
    case 'locked candidates':
      return within(view.places(units[0], digits[0]), groups[clears[0]]) ? rest(clears[0]).map((c) => [c, digits[0]]) : null;
    case 'naked subset':
    case 'naked quad':
      return cells.length === digits.length && cells.every((c) => within([...view.open[c]], digits)) ? rest(units[0]).flatMap((c) => digits.map((d): Mark => [c, d])) : null;
    case 'hidden subset':
    case 'hidden quad':
      return cells.length === digits.length && digits.every((d) => within(view.places(units[0], d), cells))
        ? cells.flatMap((c) => every.filter((d) => !digits.includes(d)).map((d): Mark => [c, d]))
        : null;
    case 'x-wing':
    case 'swordfish':
    case 'jellyfish':
      return units.length === clears.length && units.every((unit) => within(view.places(unit, digits[0]), clears.flatMap((u) => groups[u])))
        ? clears.flatMap(rest).map((c) => [c, digits[0]])
        : null;
    case 'rule': {
      // Try every way of filling the cage, and see what never comes up.
      const { cells: cage, fits } = step.rule;
      const seen = new Set<string>();
      const fill = (digits: number[]): void => {
        if (digits.length < cage.length) for (const d of view.open[cage[digits.length]]) fill([...digits, d]);
        else if (fits(digits)) digits.forEach((d, k) => seen.add(`${cage[k]}=${d}`));
      };
      fill([]);
      if (step.out.some(([c, d]) => seen.has(`${c}=${d}`))) return null;
      if (cells.length > 1 || digits.length > 1) return step.out;
      return every.filter((d) => seen.has(`${cells[0]}=${d}`)).join() === digits.join() ? settled() : null;
    }
  }
}

/** Everything a hint promises, for a board and its solution. */
function check(hint: Hint<Cage>, board: number[], solution: number[], geom = BOARD): void {
  const { cell, digit, steps, first, way } = hint;
  assert.equal(digit, solution[cell], 'the digit is right');
  assert.equal(board[cell], 0);
  assert.ok(follow(first, new View(board, geom)), `the first step can be seen on the board: ${JSON.stringify(first)}`);
  assert.equal(way.length, steps);
  const view = new View(board, geom);
  for (const step of way) {
    const out = follow(step, view);
    assert.ok(out, `each step holds after those before it, and rests on no other: ${JSON.stringify(step)}`);
    view.strike(out);
  }
  assert.deepEqual([way[steps - 1].cells, way[steps - 1].digits], [[cell], [digit]], 'and the last one settles the cell');
}

// ------------------------------------------------------------------------- tests

interface Cage extends HintRule {
  /** Whether these digits can stand in its cells, in the same order. */
  fits(digits: number[]): boolean;
}

test('hints alone solve a puzzle, each with a way that can be followed', () => {
  const seen = new Set<string>();
  // Backwards as well, or the harder ones would hardly ever get a turn.
  for (const tools of [TOOLS, [...TOOLS].reverse()]) {
    for (const puzzle of PUZZLES) {
      const board = parse(puzzle);
      const solution = solve([...board]);
      while (board.includes(0)) {
        const hint = findHint(board, BOARD, { tools });
        assert.ok(hint, puzzle);
        check(hint, board, solution);
        for (const { technique } of hint.way) seen.add(technique);
        board[hint.cell] = hint.digit;
      }
      assert.equal(findHint(board, BOARD), null);
    }
  }
  assert.equal(seen.size, 10, `all of them came up: ${[...seen].join(', ')}`);
});

test('with one cell left in a row, that is the hint', () => {
  const solution = solve(parse(PUZZLES[0]));
  const board = solution.map((d, i) => (i === 40 || i === 60 ? 0 : d));
  const hint = findHint(board, BOARD);
  assert.deepEqual([hint?.steps, hint?.first.technique], [1, 'hidden single']);
});

test('a digit the player holds comes first, and a cell with a joker is no answer', () => {
  const board = parse(PUZZLES[0]);
  const solution = solve([...board]);
  for (const d of DIGITS) {
    const hint = findHint(board, BOARD, { first: new Set([d]) });
    assert.equal(hint?.digit, d);
    check(hint, board, solution);
  }
  const none = findHint(board, BOARD, { first: new Set() });
  assert.ok(none, 'nothing in the hand: any digit then');

  const next = findHint(board, BOARD, { taken: new Set([none.cell]) });
  assert.ok(next && next.cell !== none.cell);
  check(next, board, solution);
});

test('only the tools that are asked for are used', () => {
  const board = parse(PUZZLES[1]);
  let hint = findHint(board, BOARD, { tools: [] });
  while (hint) {
    assert.ok(hint.way.every(({ technique }) => technique.endsWith('single')));
    board[hint.cell] = hint.digit;
    hint = findHint(board, BOARD, { tools: [] });
  }
  assert.ok(board.includes(0), 'this one needs more than singles');
  assert.ok(findHint(board, BOARD));
});

// ------------------------------------------------------- with rules of the game's own

/** A total for a few cells that all differ. */
const total = (cells: number[], sum: number): Cage => ({
  cells,
  fits: (digits) => new Set(digits).size === digits.length && digits.reduce((a, b) => a + b, 0) === sum,
  keep(masks) {
    const kept = masks.map(() => 0);
    const fill = (i: number, used: number, left: number, digits: number[]): void => {
      if (i === masks.length) {
        if (left === 0) digits.forEach((d, k) => (kept[k] |= 1 << (d - 1)));
        return;
      }
      for (const d of DIGITS) if (masks[i] & ~used & (1 << (d - 1)) && d <= left) fill(i + 1, used | (1 << (d - 1)), left - d, [...digits, d]);
    };
    fill(0, 0, sum, []);
    return kept.includes(0) ? null : kept;
  },
});

/** Numbers between 0 and 1, always the same ones for the same seed. */
const seeded = (seed: number) => (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;

/** Cut a solved board into cages of two to four cells. `may` says whether a cell can join a cage. */
function cut(solution: number[], side: number, random: () => number, may: (cage: number[], c: number) => boolean): number[][] {
  const free = new Set(solution.keys());
  const cages: number[][] = [];
  while (free.size > 0) {
    const cage = [[...free][0]];
    free.delete(cage[0]);
    const size = 2 + Math.floor(random() * 3);
    while (cage.length < size) {
      const next = cage.flatMap((c) => [c % side < side - 1 ? c + 1 : -1, c % side > 0 ? c - 1 : -1, c + side, c - side]).filter((c) => free.has(c) && may(cage, c));
      if (next.length === 0) break;
      const c = next[Math.floor(random() * next.length)];
      cage.push(c);
      free.delete(c);
    }
    cages.push(cage);
  }
  return cages;
}

test('cages: the totals settle cells too, and every step can be followed', () => {
  const solution = solve(parse(PUZZLES[0]));
  const totalOf = (cells: number[]): Cage => total(cells, cells.reduce((sum, c) => sum + solution[c], 0));
  let byTotals = 0;
  let given = 0;
  for (const seed of [11, 22, 33]) {
    const cages = cut(solution, 9, seeded(seed), (cage, c) => cage.every((o) => solution[o] !== solution[c])).map(totalOf);
    const peers = PEERS.map((all, c) => [...new Set([...all, ...cages.filter(({ cells }) => cells.includes(c)).flatMap(({ cells }) => cells)])].filter((p) => p !== c));
    // A row, a column and a box come to 45, so what the cages inside leave over has a total as well.
    const rest = UNITS.flatMap((unit) => {
      const inside = cages.filter(({ cells }) => within(cells, unit));
      const left = unit.filter((c) => !inside.some(({ cells }) => cells.includes(c)));
      return left.length > 0 && left.length < 5 ? [totalOf(left)] : [];
    });
    const geom = { ...BOARD, peers };
    const board = new Array<number>(81).fill(0);
    while (board.includes(0)) {
      const hint = findHint<Cage>(board, geom, { tools: [cages, 'locked', rest, 'naked 2', 'hidden 2', 'naked 3', 'fish 2'] });
      const cell = hint?.cell ?? board.indexOf(0);
      if (hint) {
        check(hint, board, solution, geom);
        if (hint.first.technique === 'rule') byTotals += 1;
      } else given += 1;
      board[cell] = solution[cell];
    }
  }
  assert.ok(byTotals > 20 && given < 40, `${byTotals} hints began with a total, ${given} cells had to be given`);
});

test('a cage with one cell left is settled in one step', () => {
  const solution = solve(parse(PUZZLES[0]));
  const cage = total([0, 1, 10], solution[0] + solution[1] + solution[10]);
  const board = new Array<number>(81).fill(0);
  board[0] = solution[0];
  board[1] = solution[1];
  const hint = findHint<Cage>(board, BOARD, { tools: [[cage]] });
  assert.ok(hint);
  assert.deepEqual([hint.cell, hint.digit, hint.steps, hint.first.technique], [10, solution[10], 1, 'rule']);
  assert.ok(hint.first.technique === 'rule' && hint.first.rule === cage);
});

// ------------------------------------------------------------- with fewer digits

/** Rows and columns and nothing else, with as many digits as the board is wide. */
function square(side: number): HintGeometry {
  const line = Array.from({ length: side }, (_, i) => i);
  const units = [...line.map((r) => line.map((c) => r * side + c)), ...line.map((c) => line.map((r) => r * side + c))];
  const cells = units.slice(0, side).flat();
  return {
    digits: side,
    units,
    peers: cells.map((c) => [...new Set(units.filter((unit) => unit.includes(c)).flat())].filter((p) => p !== c)),
    overlaps: [],
    lines: [line, line.map((n) => n + side)],
    order: [...units.keys()],
  };
}
const shuffled = <T>(all: T[], random: () => number): T[] => all.map((it) => ({ it, at: random() })).sort((a, b) => a.at - b.at).map(({ it }) => it);
/** A solved board of that size. */
function filled(side: number, random: () => number): number[] {
  const mix = (): number[] => shuffled([...Array(side).keys()], random);
  const [rows, columns, digits] = [mix(), mix(), mix()];
  return rows.flatMap((r) => columns.map((c) => digits[(r + c) % side] + 1));
}

test('boards from 4 to 7 wide, with as many digits', () => {
  const seen = new Set<string>();
  for (const side of [4, 5, 6, 7]) {
    const geom = square(side);
    let given = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const random = seeded(seed * 1000 + side);
      const solution = filled(side, random);
      let board = [...solution];
      for (const c of shuffled([...solution.keys()], random)) {
        const without = board.map((d, i) => (i === c ? 0 : d));
        if (solutions(without, geom, 2).length === 1) board = without;
      }
      while (board.includes(0)) {
        const hint = findHint(board, geom, { tools: seed % 2 ? TOOLS : [...TOOLS].reverse() });
        const cell = hint?.cell ?? board.indexOf(0);
        if (hint) {
          check(hint, board, solution, geom);
          for (const { technique } of hint.way) seen.add(technique);
        } else given += 1;
        board[cell] = solution[cell];
      }
    }
    assert.ok(given <= side, `${side} by ${side}: ${given} cells had to be given`);
  }
  assert.ok(seen.has('naked single') && seen.has('hidden single'), `only ${[...seen].join(', ')} came up`);
});

const WORKED = {
  '+': (digits: number[]) => digits.reduce((a, b) => a + b),
  '×': (digits: number[]) => digits.reduce((a, b) => a * b),
  '−': (digits: number[]) => Math.max(...digits) - Math.min(...digits),
  '÷': (digits: number[]) => Math.max(...digits) / Math.min(...digits),
};
/** A cage with a sign. A digit may stand in it twice, where the two cells share no line. */
function signed(cells: number[], solution: number[], random: () => number, peers: number[][]): Cage {
  const its = cells.map((c) => solution[c]);
  const signs = (Object.keys(WORKED) as (keyof typeof WORKED)[]).filter((sign) => '+×'.includes(sign) || (cells.length === 2 && Number.isInteger(WORKED[sign](its))));
  const sign = signs[Math.floor(random() * signs.length)];
  const target = WORKED[sign](its);
  const differ = cells.flatMap((c, i) => cells.flatMap((o, j) => (j < i && peers[c].includes(o) ? [[i, j]] : [])));
  const fits = (digits: number[]): boolean => differ.every(([i, j]) => digits[i] !== digits[j]) && WORKED[sign](digits) === target;
  return {
    cells,
    fits,
    keep(masks) {
      const kept = masks.map(() => 0);
      const fill = (digits: number[]): void => {
        if (digits.length < masks.length) {
          for (const d of DIGITS) if (masks[digits.length] & (1 << (d - 1))) fill([...digits, d]);
        } else if (fits(digits)) digits.forEach((d, i) => (kept[i] |= 1 << (d - 1)));
      };
      fill([]);
      return kept.includes(0) ? null : kept;
    },
  };
}

test('cages with a sign, on an empty board from 4 to 7 wide', () => {
  const seen = new Set<string>();
  for (const side of [4, 5, 6, 7]) {
    const geom = square(side);
    let given = 0;
    let twice = 0;
    for (const seed of [1, 2, 3, 4]) {
      const random = seeded(seed * 100 + side);
      const solution = filled(side, random);
      const cages = cut(solution, side, random, () => true).filter((cells) => cells.length > 1).map((cells) => signed(cells, solution, random, geom.peers));
      twice += cages.filter(({ cells }) => new Set(cells.map((c) => solution[c])).size < cells.length).length;
      const board = new Array<number>(side * side).fill(0);
      while (board.includes(0)) {
        const hint = findHint<Cage>(board, geom, { tools: [cages, 'naked 2', 'hidden 2', 'naked 3', 'fish 2'] });
        const cell = hint?.cell ?? board.indexOf(0);
        if (hint) {
          check(hint, board, solution, geom);
          for (const { technique } of hint.way) seen.add(technique);
        } else given += 1;
        board[cell] = solution[cell];
      }
    }
    const cells = 4 * side * side;
    assert.ok(twice > 0 && given < cells / 4, `${side} by ${side}: ${twice} cages with a digit twice, ${given} of ${cells} cells had to be given`);
  }
  assert.equal(seen.size, 6, `singles, pairs, an X-wing and the cages: ${[...seen].join(', ')}`);
});
