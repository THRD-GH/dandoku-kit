/**
 * Undo and redo for a board whose cells hold a digit and pencil marks as bits, and what of it is
 * stored with the game. So undo goes back to the beginning after a break and after a new version
 * as well. It needs no page.
 *
 * Of every step only the cells that it changed are kept. That way some hundred steps are a few
 * kilobytes, on a large board too.
 */

/** The digit in each cell, 0 for none, and its marks as bits. A game that has both can be the board itself. */
export interface Board {
  values: number[];
  marks: number[];
}

/** What was in the cells that a step changed: cell, digit, marks, cell, digit, marks and so on. */
export type Step = number[];

/** The steps as they are stored, each list with the next one at its end. Killer and Variants store the same. */
export interface StoredSteps {
  past?: Step[];
  future?: Step[];
}

export class Steps {
  private readonly board: Board;
  private readonly past: Step[];
  private future: Step[];

  /**
   * For a game that begins, or one that goes on from where it was stored. A backup is a file that
   * anybody can edit, so steps that cannot be right are left out, and undo ends where the board
   * was stored. The same goes for a game that was stored without any.
   */
  constructor(board: Board, digits: number, { past, future }: StoredSteps = {}) {
    const isStep = (step: unknown): boolean =>
      Array.isArray(step) &&
      step.length % 3 === 0 &&
      step.every((n, i) => Number.isInteger(n) && n >= 0 && n < [board.values.length, digits + 1, 2 ** digits][i % 3]);
    const good = (steps: unknown): Step[] => (Array.isArray(steps) && steps.every(isStep) ? [...steps] : []);
    this.board = board;
    this.past = good(past);
    this.future = good(future);
  }

  /**
   * Whatever `change` does to the board is one step, however many cells it is about. One that
   * changes nothing is none, and false is returned.
   */
  take(change: () => void): boolean {
    const { board } = this;
    const values = board.values.slice();
    const marks = board.marks.slice();
    change();
    const step = values.flatMap((value, cell) =>
      value === board.values[cell] && marks[cell] === board.marks[cell] ? [] : [cell, value, marks[cell]],
    );
    if (step.length === 0) return false;
    this.past.push(step);
    this.future = [];
    return true;
  }

  private move(from: Step[], to: Step[]): number[] | null {
    const step = from.pop();
    if (!step) return null;
    const { values, marks } = this.board;
    const cells = step.filter((_, i) => i % 3 === 0);
    to.push(cells.flatMap((cell) => [cell, values[cell], marks[cell]]));
    cells.forEach((cell, k) => {
      values[cell] = step[3 * k + 1];
      marks[cell] = step[3 * k + 2];
    });
    return cells;
  }

  /** The cells that are different now, or null if there was nothing to take back. */
  undo = (): number[] | null => this.move(this.past, this.future);
  redo = (): number[] | null => this.move(this.future, this.past);

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /**
   * How many steps lead back to the last board without a wrong digit. 0 if there is none now, and
   * if there was one from the first step that is known.
   */
  sinceWrong(solution: readonly number[]): number {
    const wrong = (): boolean => this.board.values.some((value, cell) => value !== 0 && value !== solution[cell]);
    let steps = 0;
    while (wrong() && this.undo()) steps++;
    const found = !wrong();
    for (let i = 0; i < steps; i++) this.redo();
    return found ? steps : 0;
  }

  /** To be stored with the board as it is now. */
  get stored(): Required<StoredSteps> {
    return { past: [...this.past], future: [...this.future] };
  }
}
