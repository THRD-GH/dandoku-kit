/**
 * What a hint says: one cell the board settles, and why. For any puzzle whose groups
 * hold every digit once: 1 to 9, or fewer on a smaller board.
 *
 * Every step here is a single deduction that can be followed on the board as it
 * stands, or after the steps it rests on, and each one knows which those are. So
 * a hint can take the shortest way to a cell and then explain a step that is
 * there to be seen now, rather than one resting on work nobody has done.
 *
 * Reading the answer out of a solver cannot do that: a solver reports the cells
 * a technique changed, so a cell already down to one candidate changes nothing
 * and is passed over for one further on, whose answer needs placements the
 * player has not made.
 *
 * Nothing here knows which game it is in. The groups, who sees whom and where they
 * overlap are passed in, and so are rules only one game has, such as the total of a
 * cage. It has no part in making puzzles.
 */

export type HintTechnique =
  | 'hidden single'
  | 'naked single'
  | 'locked candidates'
  | 'naked subset'
  | 'hidden subset'
  | 'naked quad'
  | 'hidden quad'
  | 'x-wing'
  | 'swordfish'
  | 'jellyfish';

/** A digit in a cell. */
export type Mark = [cell: number, digit: number];

/**
 * A rule of the game's own. It says what is left for a few cells, and has to be right
 * for any masks it is given, because it is also asked with some digits put back, to
 * find out which steps it rests on.
 */
export interface HintRule {
  /** The cells it speaks of. */
  cells: number[];
  /**
   * What each of those cells can be, given what all of them could be. Both as masks, in
   * the order of `cells`: 1 for the digit 1, 2 for a 2, 4 for a 3, 5 for "1 or 3". An
   * entry on the board has only its own digit. Null if nothing fits.
   */
  keep(masks: number[]): number[] | null;
}

interface Step {
  /** The groups it is read in. Two or more for a fish, none for a naked single. */
  units: number[];
  /** The groups its digits are cleared from. None where it answers a cell. */
  clears: number[];
  cells: number[];
  digits: number[];
}

interface GroupStep extends Step {
  technique: HintTechnique;
}

/**
 * A step by one of the game's own rules. `cells` are the ones it changes, and `digits`
 * what is left for them between them. With one of each, it settles that cell.
 */
interface RuleStep<Rule> extends Step {
  technique: 'rule';
  rule: Rule;
  /** What it rules out. */
  out: Mark[];
}

/** Only a game with rules of its own gets steps by them. */
export type HintStep<Rule = never> = GroupStep | ([Rule] extends [never] ? never : RuleStep<Rule>);

export interface Hint<Rule = never> {
  /** The cell that is settled, and its digit. */
  cell: number;
  digit: number;
  /** How many deductions lead to it, the last one included. */
  steps: number;
  /** The first of them, which rests on the board alone. With one step it is the whole reason. */
  first: HintStep<Rule>;
  /** All of them, in an order in which each can be followed after those before it. */
  way: HintStep<Rule>[];
}

/** Everything about the board's shape that a hint needs. */
export interface HintGeometry {
  /** How many digits there are, counted from 1. Nine if nothing is said. */
  digits?: number;
  /** Every group that holds each digit once: rows, columns, regions and whatever else is in play. */
  units: number[][];
  /** The cells each cell has to differ from. */
  peers: number[][];
  /** Ordered pairs of groups sharing two or more cells, for locked candidates. */
  overlaps: { a: number; b: number; shared: number[] }[];
  /** The two sets of lines a fish is read across: rows against columns. */
  lines: [number[], number[]];
  /** The groups in the order they are easiest to read, where several would do. */
  order: number[];
}

/** Everything beyond a single, easiest first. The number is that of the cells or lines. */
export const TOOLS = [
  'locked',
  'naked 2',
  'hidden 2',
  'naked 3',
  'hidden 3',
  'naked 4',
  'hidden 4',
  'fish 2',
  'fish 3',
  'fish 4',
] as const;
export type HintTool = (typeof TOOLS)[number];

export interface HintWishes<Rule extends HintRule = never> {
  /** Cells that count as some digit but take no entry, such as one with a joker on it. */
  taken?: ReadonlySet<number>;
  /** Digits to settle first, such as those the player has a card for. Others only if there is no way to one of these. */
  first?: ReadonlySet<number>;
  /**
   * What to use beyond a single, easiest first: tools from the list above, and sets of the
   * game's own rules. Each comes in only where those before it settle nothing.
   */
  tools?: readonly (HintTool | readonly Rule[])[];
}

/** A step with the numbers of every step it rests on, its own included. */
type Known<Rule> = HintStep<Rule> & { rests: Set<number>; rank: number };

const bit = (digit: number): number => 1 << (digit - 1);
const popcount = (mask: number): number => {
  let n = 0;
  while (mask) {
    mask &= mask - 1;
    n++;
  }
  return n;
};

/** Every group of `size` out of `from`, in order. */
function* groupsOf<T>(from: T[], size: number): Generator<T[]> {
  const pick = function* (start: number, chosen: T[]): Generator<T[]> {
    if (chosen.length === size) {
      yield chosen;
      return;
    }
    for (let i = start; i < from.length; i++) yield* pick(i + 1, [...chosen, from[i]]);
  };
  yield* pick(0, []);
}

/** Those digits in the cells of `cells` that are not among `inside`. */
const outside = (cells: number[], inside: number[], digits: number[]): Mark[] =>
  cells.filter((c) => !inside.includes(c)).flatMap((c) => digits.map((d): Mark => [c, d]));

/**
 * The cell the board settles with the least work, and the first step on the way
 * to it. `board` holds the digit of each cell, 0 where it is empty. Null when
 * nothing here settles a cell: the position needs more than these techniques.
 */
export function findHint<Rule extends HintRule = never>(
  board: number[],
  geom: HintGeometry,
  { taken, first, tools = TOOLS }: HintWishes<Rule> = {},
): Hint<Rule> | null {
  const { digits: highest = 9, units, peers, overlaps, lines, order } = geom;
  const cells = board.length;
  const DIGITS = Array.from({ length: highest }, (_, i) => i + 1);
  /** All of them, as a mask. */
  const ALL = (1 << highest) - 1;
  const digitsOf = (mask: number): number[] => DIGITS.filter((d) => (mask & bit(d)) !== 0);

  /** What each cell can take, from the entries alone. */
  const atFirst = new Uint16Array(cells);
  for (let i = 0; i < cells; i++) {
    if (board[i] !== 0) continue;
    let mask = ALL;
    for (const p of peers[i]) if (board[p] !== 0) mask &= ~bit(board[p]);
    atFirst[i] = mask;
  }
  /** And after everything worked out so far. */
  const cand = Uint16Array.from(atFirst);

  /** The board with everything worked out so far. */
  const known = [...board];
  const steps: Known<Rule>[] = [];
  const goals: { cell: number; digit: number; by: Known<Rule> }[] = [];
  /** The step that ruled a digit out of a cell. None where the entries do. */
  const ruledBy = new Map<number, Known<Rule>>();
  const at = (cell: number, digit: number): number => cell * highest + digit - 1;
  /** How hard the tool in use is. */
  let rank = 0;

  const can = (cell: number, digit: number): boolean =>
    known[cell] === 0 && (cand[cell] & bit(digit)) !== 0;
  const open = (unit: number): number[] => units[unit].filter((c) => known[c] === 0);
  const places = (unit: number, digit: number): number[] =>
    units[unit].filter((c) => can(c, digit));
  const placed = (unit: number, digit: number): boolean =>
    units[unit].some((c) => known[c] === digit);

  /** A step that holds because of others. */
  const after = (step: HintStep<Rule>, others: Iterable<Known<Rule>>): Known<Rule> => {
    const rests = new Set<number>();
    for (const other of others) for (const n of other.rests) rests.add(n);
    return { ...step, rests, rank };
  };
  /** A step that holds because those digits are ruled out. */
  const resting = (step: GroupStep, on: Mark[]): Known<Rule> =>
    after(step as HintStep<Rule>, on.flatMap(([cell, digit]) => ruledBy.get(at(cell, digit)) ?? []));

  const take = (step: Known<Rule>, rulesOut: Mark[]): void => {
    step.rests.add(steps.length);
    steps.push(step);
    for (const [cell, digit] of rulesOut) {
      if (board[cell] !== 0 || !(cand[cell] & bit(digit))) continue;
      cand[cell] &= ~bit(digit);
      ruledBy.set(at(cell, digit), step);
    }
  };

  /** The step settles this cell. */
  const settle = (cell: number, digit: number, step: Known<Rule>): void => {
    known[cell] = digit;
    if (!taken?.has(cell)) goals.push({ cell, digit, by: step });
    take(step, [
      ...DIGITS.filter((d) => d !== digit).map((d): Mark => [cell, d]),
      ...peers[cell].map((p): Mark => [p, digit]),
    ]);
  };

  /** Every cell that is settled, each by its shortest reason, until no more come. */
  const singles = (): void => {
    for (;;) {
      const found = new Map<number, Known<Rule>>();
      const offer = (step: Known<Rule>): void => {
        const other = found.get(step.cells[0]);
        if (other === undefined || step.rests.size < other.rests.size) found.set(step.cells[0], step);
      };
      rank = 0;
      for (const unit of order) {
        for (const d of DIGITS) {
          if (placed(unit, d)) continue;
          const where = places(unit, d);
          if (where.length !== 1) continue;
          offer(
            resting(
              { technique: 'hidden single', units: [unit], clears: [], cells: where, digits: [d] },
              outside(units[unit], where, [d]),
            ),
          );
        }
      }
      rank = 1;
      for (let c = 0; c < cells; c++) {
        if (known[c] !== 0 || popcount(cand[c]) !== 1) continue;
        offer(
          resting(
            { technique: 'naked single', units: [], clears: [], cells: [c], digits: digitsOf(cand[c]) },
            digitsOf(ALL & ~cand[c]).map((d): Mark => [c, d]),
          ),
        );
      }
      if (found.size === 0) return;
      for (const [cell, step] of found) settle(cell, step.digits[0], step);
    }
  };

  /** Take a pattern if it rules anything out that is not out already. */
  const pattern = (step: GroupStep, on: Mark[], rulesOut: Mark[]): boolean => {
    const news = rulesOut.filter(([cell, digit]) => can(cell, digit));
    if (news.length === 0) return false;
    take(resting(step, on), news);
    return true;
  };

  /**
   * A digit that can only go where two groups overlap leaves the rest of the
   * other group. Classic pointing and claiming is the box and line case; with
   * variants on, the same reasoning runs between a diagonal and a region, a
   * window and a row, a colour group and whatever it meets twice.
   */
  const locked = (): boolean => {
    let any = false;
    for (const { a, b, shared } of overlaps) {
      for (const d of DIGITS) {
        if (placed(a, d)) continue;
        const where = places(a, d);
        if (where.length === 0 || !where.every((c) => shared.includes(c))) continue;
        const step: GroupStep = {
          technique: 'locked candidates',
          units: [a],
          clears: [b],
          cells: where,
          digits: [d],
        };
        if (pattern(step, outside(units[a], where, [d]), outside(units[b], where, [d]))) any = true;
      }
    }
    return any;
  };

  /** Cells in one group sharing only as many candidates between them as there are cells. */
  const nakedSubset = (size: number): boolean => {
    let any = false;
    for (let unit = 0; unit < units.length; unit++) {
      const free = open(unit);
      if (free.length <= size) continue;
      for (const group of groupsOf(free, size)) {
        const mask = group.reduce((all, c) => all | cand[c], 0);
        if (popcount(mask) !== size) continue;
        const digits = digitsOf(mask);
        const step: GroupStep = {
          technique: size === 4 ? 'naked quad' : 'naked subset',
          units: [unit],
          clears: [unit],
          cells: group,
          digits,
        };
        const on = group.flatMap((c) => digitsOf(ALL & ~mask).map((d): Mark => [c, d]));
        if (pattern(step, on, outside(units[unit], group, digits))) any = true;
      }
    }
    return any;
  };

  /** Digits in one group that can only go in as few cells as there are digits. */
  const hiddenSubset = (size: number): boolean => {
    let any = false;
    for (let unit = 0; unit < units.length; unit++) {
      const free = open(unit);
      if (free.length <= size) continue;
      const missing = DIGITS.filter((d) => !placed(unit, d) && places(unit, d).length > 0);
      for (const digits of groupsOf(missing, size)) {
        const group = free.filter((c) => digits.some((d) => can(c, d)));
        if (group.length !== size) continue;
        const others = DIGITS.filter((d) => !digits.includes(d));
        const step: GroupStep = {
          technique: size === 4 ? 'hidden quad' : 'hidden subset',
          units: [unit],
          clears: [],
          cells: group,
          digits,
        };
        const rulesOut = group.flatMap((c) => others.map((d): Mark => [c, d]));
        if (pattern(step, outside(units[unit], group, digits), rulesOut)) any = true;
      }
    }
    return any;
  };

  /**
   * A digit held to the same few cross lines across as many lines: the fish.
   * Two lines is an X-wing, three a swordfish, four a jellyfish.
   */
  const fish = (size: number): boolean => {
    let any = false;
    const named: HintTechnique = size === 2 ? 'x-wing' : size === 3 ? 'swordfish' : 'jellyfish';
    for (const [bases, covers] of [lines, [lines[1], lines[0]]] as [number[], number[]][]) {
      const coverOf = new Map<number, number>();
      for (const unit of covers) for (const c of units[unit]) coverOf.set(c, unit);
      for (const d of DIGITS) {
        const usable = bases.filter((unit) => {
          if (placed(unit, d)) return false;
          const n = places(unit, d).length;
          return n >= 2 && n <= size;
        });
        if (usable.length < size) continue;
        for (const group of groupsOf(usable, size)) {
          const spots = group.flatMap((unit) => places(unit, d));
          const cover = new Set(spots.map((c) => coverOf.get(c) as number));
          if (cover.size !== size) continue;
          const step: GroupStep = {
            technique: named,
            units: group,
            clears: [...cover],
            cells: spots,
            digits: [d],
          };
          const on = group.flatMap((unit) => outside(units[unit], spots, [d]));
          const rulesOut = [...cover].flatMap((unit) => outside(units[unit], spots, [d]));
          if (pattern(step, on, rulesOut)) any = true;
        }
      }
    }
    return any;
  };

  /** What each rule was last asked about. The same again would get the same answer. */
  const asked = new Map<Rule, number[]>();

  /** What one of the game's own rules adds to what is known. */
  const byRule = (rule: Rule): boolean => {
    /** What its cells could be if only those steps had been taken. */
    const masksAfter = (some: ReadonlySet<Known<Rule>>): number[] =>
      rule.cells.map((c) => {
        if (board[c] !== 0) return bit(board[c]);
        const out = digitsOf(atFirst[c] & ~cand[c]).filter((d) => some.has(ruledBy.get(at(c, d))!));
        return out.reduce((mask, d) => mask & ~bit(d), atFirst[c]);
      });

    /** One step for each cell it settles, and one for everything else it rules out. */
    const conclude = (kept: number[] | null, restsOn: (holds: (kept: number[]) => boolean) => Iterable<Known<Rule>>): boolean => {
      if (kept === null) return false;
      const news = rule.cells.flatMap((c, i) => (known[c] === 0 && (cand[c] & ~kept[i]) !== 0 ? [i] : []));
      const step = (which: number[]): HintStep<Rule> =>
        ({
          technique: 'rule',
          rule,
          units: [],
          clears: [],
          cells: which.map((i) => rule.cells[i]),
          digits: digitsOf(which.reduce((all, i) => all | (cand[rule.cells[i]] & kept[i]), 0)),
          out: which.flatMap((i) => digitsOf(cand[rule.cells[i]] & ~kept[i]).map((d): Mark => [rule.cells[i], d])),
        }) as unknown as HintStep<Rule>;

      // All of them before any is taken, because taking one changes what the others rest on.
      const ready = news
        .filter((i) => popcount(kept[i]) === 1)
        .map((i) => ({ i, step: after(step([i]), restsOn((now) => now[i] === kept[i])) }));
      const wide = news.filter((i) => popcount(kept[i]) !== 1);
      if (wide.length > 0) {
        const narrows = step(wide) as RuleStep<Rule>;
        const holds = (now: number[]): boolean => wide.every((i) => (cand[rule.cells[i]] & now[i] & ~kept[i]) === 0);
        take(after(narrows as unknown as HintStep<Rule>, restsOn(holds)), narrows.out);
      }
      for (const { i, step: settling } of ready) {
        const cell = rule.cells[i];
        if (known[cell] === 0) settle(cell, digitsOf(kept[i])[0], settling);
      }
      return news.length > 0;
    };

    const now = rule.cells.map((c) => (board[c] !== 0 ? bit(board[c]) : cand[c]));
    const last = asked.get(rule);
    if (last?.every((mask, i) => mask === now[i])) return false;
    asked.set(rule, now);

    // The board alone comes first, because what follows from that rests on no other step.
    if (!last && conclude(rule.keep(masksAfter(new Set())), () => [])) return true;
    const behind = new Set(
      rule.cells.flatMap((c) => digitsOf(atFirst[c] & ~cand[c]).map((d) => ruledBy.get(at(c, d))!)),
    );
    if (behind.size === 0) return false;
    // Leave out every step it would hold without, the ones that took most work first.
    return conclude(rule.keep(now), (holds) => {
      const needed = new Set(behind);
      for (const step of [...behind].sort((a, b) => b.rests.size - a.rests.size)) {
        needed.delete(step);
        const without = rule.keep(masksAfter(needed));
        if (without === null || !holds(without)) needed.add(step);
      }
      return needed;
    });
  };

  /** The settled cell with the shortest way to it, and the step that opens it. */
  const nearest = (digits?: ReadonlySet<number>): Hint<Rule> | null => {
    const [goal] = goals
      .filter(({ digit }) => !digits || digits.has(digit))
      .sort((a, b) => a.by.rests.size - b.by.rests.size);
    if (goal === undefined) return null;
    const way = [...goal.by.rests].sort((a, b) => a - b).map((n) => steps[n]);
    const [opening] = way
      .filter((step) => step.rests.size === 1)
      .sort((a, b) => a.rank - b.rank || a.cells.length - b.cells.length);
    return { cell: goal.cell, digit: goal.digit, steps: way.length, first: opening, way };
  };

  const use = (tool: HintTool | readonly Rule[]): boolean => {
    if (typeof tool !== 'string') {
      let any = false;
      for (const rule of tool) if (byRule(rule)) any = true;
      return any;
    }
    const [name, size] = tool.split(' ');
    if (name === 'naked') return nakedSubset(Number(size));
    if (name === 'hidden') return hiddenSubset(Number(size));
    return name === 'fish' ? fish(Number(size)) : locked();
  };

  for (;;) {
    singles();
    const found = nearest(first);
    if (found !== null) return found;
    const more = tools.some((tool, i) => {
      rank = 2 + i;
      return use(tool);
    });
    if (!more) return nearest();
  }
}
