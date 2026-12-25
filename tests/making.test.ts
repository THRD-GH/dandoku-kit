import assert from 'node:assert/strict';
import test from 'node:test';
import { answerWith, makingWith } from '../web/making.ts';

/** A worker that answers when the test tells it to. */
class PretendWorker {
  static all: PretendWorker[] = [];
  onmessage: (event: { data: unknown }) => void = () => {};
  onerror: () => void = () => {};
  asked: number[] = [];
  gone = false;
  constructor() {
    PretendWorker.all.push(this);
  }
  postMessage(id: number): void {
    this.asked.push(id);
  }
  terminate(): void {
    this.gone = true;
  }
  done(id: number): void {
    this.onmessage({ data: { puzzle: `puzzle ${id}` } });
  }
}
const workers = PretendWorker.all;

const NOT_YET = 'not yet';
const now = <T>(answer: Promise<T>): Promise<T | string> =>
  Promise.race([answer, new Promise<string>((resolve) => setTimeout(resolve, 5, NOT_YET))]);

/** A game that keeps what it is given, and can do without the worker. */
function game(start: () => unknown = () => new PretendWorker()) {
  workers.length = 0;
  const kept = new Map<number, string>();
  const onPage: number[] = [];
  return {
    kept,
    onPage,
    ...makingWith<number, string>({
      start: start as () => Worker,
      name: String,
      find: (id) => kept.get(id) ?? null,
      keep: (id, puzzle) => void kept.set(id, puzzle),
      make: (id) => {
        onPage.push(id);
        if (id > 90) throw new Error(`there is no puzzle ${id}`);
        return `puzzle ${id}`;
      },
    }),
  };
}

test('a puzzle is made once, kept, and not made again', async () => {
  const { getPuzzle, kept } = game();
  const wanted = getPuzzle(4);
  workers[0].done(4);
  assert.equal(await wanted, 'puzzle 4');
  assert.equal(await getPuzzle(4), 'puzzle 4');
  assert.deepEqual([...kept], [[4, 'puzzle 4']]);
  assert.deepEqual(workers.map((worker) => worker.asked), [[4]]);
});

test('the same worker makes the next one', async () => {
  const { getPuzzle } = game();
  const one = getPuzzle(1);
  workers[0].done(1);
  await one;
  const two = getPuzzle(2);
  workers[0].done(2);
  assert.equal(await two, 'puzzle 2');
  assert.equal(workers.length, 1);
});

test('called off: the work stops, and the next puzzle does not wait for it', async () => {
  const { getPuzzle, callOff, kept } = game();
  const hard = getPuzzle(1);
  callOff();
  assert.equal(await hard, null);
  assert.equal(workers[0].gone, true);
  const easy = getPuzzle(2);
  workers[0].done(1);
  assert.equal(await now(easy), NOT_YET, 'an answer from a worker that was stopped counts for nothing');
  workers[1].done(2);
  assert.equal(await easy, 'puzzle 2');
  assert.deepEqual([...kept.keys()], [2]);
});

test('another puzzle asked for takes the place of the first', async () => {
  const { getPuzzle } = game();
  const first = getPuzzle(1);
  const second = getPuzzle(2);
  assert.equal(await first, null);
  workers[1].done(2);
  assert.equal(await second, 'puzzle 2');
});

test('a puzzle the game has already ends the wait for another', async () => {
  const { getPuzzle, kept } = game();
  kept.set(7, 'puzzle 7');
  const first = getPuzzle(1);
  assert.equal(await getPuzzle(7), 'puzzle 7');
  assert.equal(await first, null);
  assert.equal(workers[0].gone, true);
});

test('a player joins the making of the one that was being prepared', async () => {
  const { getPuzzle, prepare } = game();
  const ahead = prepare(3);
  const wanted = getPuzzle(3);
  assert.deepEqual(workers[0].asked, [3], 'asked for once');
  workers[0].done(3);
  assert.deepEqual([await ahead, await wanted], ['puzzle 3', 'puzzle 3']);
});

test('calling off lets go on what was being prepared', async () => {
  const { getPuzzle, prepare, callOff } = game();
  const ahead = prepare(3);
  callOff();
  const wanted = getPuzzle(3);
  callOff();
  assert.equal(await wanted, null);
  assert.equal(await now(ahead), NOT_YET);
  workers[0].done(3);
  assert.equal(await ahead, 'puzzle 3');
});

test('preparing gives way to a player, and never the other way round', async () => {
  const { getPuzzle, prepare } = game();
  const ahead = prepare(1);
  const wanted = getPuzzle(2);
  assert.equal(await ahead, null);
  assert.equal(await prepare(3), null);
  workers[1].done(2);
  assert.equal(await wanted, 'puzzle 2');
  assert.equal(workers.length, 2);
});

test('of two prepared, the newer one is made', async () => {
  const { prepare } = game();
  const [older, newer] = [prepare(1), prepare(2)];
  assert.equal(await older, null);
  workers[1].done(2);
  assert.equal(await newer, 'puzzle 2');
});

test('a maker that gives up says why to the player, and is not asked twice', async () => {
  const { getPuzzle, prepare, onPage } = game();
  const ahead = prepare(1);
  const wanted = getPuzzle(1);
  workers[0].onmessage({ data: { error: 'no such grid' } });
  await assert.rejects(wanted, /^Error: no such grid$/);
  assert.equal(await ahead, null);
  assert.deepEqual(onPage, []);
});

test('without a worker it is made on the page, for a player only', async () => {
  const broken = game();
  const wanted = broken.getPuzzle(1);
  workers[0].onerror();
  assert.equal(await wanted, 'puzzle 1');
  const ahead = broken.prepare(2);
  workers[1].onerror();
  assert.equal(await ahead, null);
  const impossible = broken.getPuzzle(99);
  workers[2].onerror();
  await assert.rejects(impossible, /there is no puzzle 99/);
  assert.deepEqual(broken.onPage, [1, 99]);

  const none = game(() => {
    throw new Error('no workers here');
  });
  const called = none.getPuzzle(5);
  none.callOff();
  assert.equal(await called, null);
  assert.equal(await none.getPuzzle(6), 'puzzle 6');
  assert.deepEqual(none.onPage, [6]);
});

test("the worker's own half answers with the puzzle, or with the reason", () => {
  const answers: unknown[] = [];
  const self = {
    onmessage: (_: { data: number }): void => {},
    postMessage: (answer: unknown) => answers.push(answer),
  };
  Object.assign(globalThis, { self });
  answerWith((id: number) => {
    if (id === 0) throw new Error('no such grid');
    return `puzzle ${id}`;
  });
  self.onmessage({ data: 8 });
  self.onmessage({ data: 0 });
  assert.deepEqual(answers, [{ puzzle: 'puzzle 8' }, { error: 'no such grid' }]);
});
