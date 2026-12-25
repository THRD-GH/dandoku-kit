/**
 * Has puzzles made in a worker, so that the page does not stand still meanwhile.
 * How a puzzle is made, where it is kept and which one comes next is the game's
 * business. This runs the work, and stops it once nobody waits for it.
 *
 * One puzzle at a time. The hardest take half a minute, and a worker busy with one
 * that was called off would keep the player waiting for the next. So it is stopped,
 * and a new worker takes its place.
 */

export interface Maker<Id, Puzzle> {
  /** Start the worker. Written out in the game, because Vite looks for it there. */
  start: () => Worker;
  /** A name for a puzzle: the same for the same puzzle, and for no other. */
  name: (id: Id) => string;
  /** The puzzle, if the game has it already. */
  find: (id: Id) => Puzzle | null;
  /** Gets every puzzle that has been made. */
  keep: (id: Id, puzzle: Puzzle) => void;
  /** Make it on the page, for a player whose browser cannot run the worker. */
  make: (id: Id) => Puzzle;
}

export interface Making<Id, Puzzle> {
  /**
   * The puzzle, for a player who is waiting. Whatever else is being made is dropped.
   * Null if it was called off, or if another one was asked for after it. It fails
   * only if the maker does.
   */
  getPuzzle: (id: Id) => Promise<Puzzle | null>;
  /**
   * Make a puzzle in advance, to have it ready. It never takes the place of one
   * that a player is waiting for, but of one that was only being prepared. Null if
   * nothing came of it. It never fails.
   */
  prepare: (id: Id) => Promise<Puzzle | null>;
  /** Nobody is waiting any more. What is being made in advance goes on. */
  callOff: () => void;
}

interface Job<Id, Puzzle> {
  id: Id;
  name: string;
  /** Everyone who is to hear of it. */
  waiting: {
    inAdvance: boolean;
    resolve: (puzzle: Puzzle | null) => void;
    reject: (error: Error) => void;
  }[];
}

/** Time to draw "Making the puzzle" before the page stands still. */
const DRAW = 50;

export function makingWith<Id, Puzzle>(maker: Maker<Id, Puzzle>): Making<Id, Puzzle> {
  let worker: Worker | null = null;
  let job: Job<Id, Puzzle> | null = null;

  /** Drop what is being made. A worker cannot be told to stop, so it has to go. */
  const drop = (): void => {
    const dropped = job;
    job = null;
    worker?.terminate();
    worker = null;
    for (const { resolve } of dropped?.waiting ?? []) resolve(null);
  };

  const finish = (done: Job<Id, Puzzle>, puzzle: Puzzle): void => {
    for (const { resolve } of done.waiting) resolve(puzzle);
    maker.keep(done.id, puzzle);
  };

  /** The maker gave up. It would give up again, so this is the end of it. */
  const fail = (failed: Job<Id, Puzzle>, words: string): void => {
    for (const { inAdvance, resolve, reject } of failed.waiting) {
      if (inAdvance) resolve(null);
      else reject(new Error(words));
    }
  };

  /** The worker cannot run: on the page then, but only for a player who is waiting. */
  const withoutWorker = (stuck: Job<Id, Puzzle>): void => {
    setTimeout(() => {
      if (job !== stuck) return;
      if (stuck.waiting.every(({ inAdvance }) => inAdvance)) return drop();
      job = null;
      try {
        finish(stuck, maker.make(stuck.id));
      } catch (error) {
        fail(stuck, error instanceof Error ? error.message : String(error));
      }
    }, DRAW);
  };

  const begin = (id: Id, name: string): Job<Id, Puzzle> => {
    const started: Job<Id, Puzzle> = { id, name, waiting: [] };
    job = started;
    try {
      if (!worker) {
        const fresh = maker.start();
        worker = fresh;
        fresh.onmessage = ({ data }: MessageEvent<{ puzzle: Puzzle } | { error: string }>) => {
          const done = job;
          if (worker !== fresh || !done) return;
          job = null;
          if ('error' in data) fail(done, data.error);
          else finish(done, data.puzzle);
        };
        // Its file did not load, or it broke down.
        fresh.onerror = () => {
          if (worker !== fresh) return;
          fresh.terminate();
          worker = null;
          if (job) withoutWorker(job);
        };
      }
      worker.postMessage(id);
    } catch {
      withoutWorker(started);
    }
    return started;
  };

  const join = (one: Job<Id, Puzzle>, inAdvance: boolean): Promise<Puzzle | null> =>
    new Promise((resolve, reject) => one.waiting.push({ inAdvance, resolve, reject }));

  const callOff = (): void => {
    if (!job) return;
    const players = job.waiting.filter(({ inAdvance }) => !inAdvance);
    job.waiting = job.waiting.filter(({ inAdvance }) => inAdvance);
    if (job.waiting.length === 0) drop();
    for (const { resolve } of players) resolve(null);
  };

  return {
    callOff,

    async getPuzzle(id) {
      const found = maker.find(id);
      if (found) {
        callOff();
        return found;
      }
      const name = maker.name(id);
      if (job && job.name !== name) drop();
      return join(job ?? begin(id, name), false);
    },

    async prepare(id) {
      const found = maker.find(id);
      if (found) return found;
      const name = maker.name(id);
      if (job && job.name !== name) {
        if (job.waiting.some(({ inAdvance }) => !inAdvance)) return null;
        drop();
      }
      return join(job ?? begin(id, name), true);
    },
  };
}

/**
 * The other half, which is all the worker's own file needs:
 *
 *   answerWith((id: PuzzleId) => generatePuzzle(id.level, id.number));
 */
export function answerWith<Id, Puzzle>(make: (id: Id) => Puzzle): void {
  // Typed by hand: the types for a worker cannot stand beside those for a page.
  const here = self as unknown as {
    onmessage: (event: MessageEvent<Id>) => void;
    postMessage: (answer: unknown) => void;
  };
  here.onmessage = ({ data }) => {
    try {
      here.postMessage({ puzzle: make(data) });
    } catch (error) {
      here.postMessage({ error: error instanceof Error ? error.message : String(error) });
    }
  };
}
