import assert from 'node:assert/strict';
import test from 'node:test';

/** A lock as the browser hands it over. It can also be taken back. */
class Lock extends EventTarget {
  released = false;
  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

const page = Object.assign(new EventTarget(), { hidden: false });
const turn = (hidden: boolean): void => {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
};

/** Requests the browser has not answered yet. */
let waiting: { grant: (lock?: Lock) => Lock; refuse: () => void }[] = [];
let locks: Lock[] = [];
const held = (): number => locks.filter((lock) => !lock.released).length;

const wakeLock = {
  request: () =>
    new Promise<Lock>((resolve, reject) => {
      waiting.push({
        grant: (lock = new Lock()) => {
          locks.push(lock);
          resolve(lock);
          return lock;
        },
        refuse: () => reject(new Error('NotAllowedError')),
      });
    }),
};
Object.defineProperty(globalThis, 'document', { value: page });
Object.defineProperty(globalThis, 'navigator', { value: { wakeLock }, configurable: true });
const { keepScreenAwake } = await import('../web/wakelock.ts');

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const answer = async (how: 'grant' | 'refuse' = 'grant'): Promise<void> => {
  const next = waiting.shift();
  assert.ok(next, 'nothing was asked for');
  next[how]();
  await settle();
};

test.beforeEach(async () => {
  keepScreenAwake(false);
  for (const request of waiting) request.refuse();
  await settle();
  waiting = [];
  locks = [];
  page.hidden = false;
});

test('the lock is held while a puzzle is open, and let go when it closes', async () => {
  keepScreenAwake(true);
  await answer();
  assert.equal(held(), 1);
  keepScreenAwake(true);
  assert.equal(waiting.length, 0, 'there is one already');
  keepScreenAwake(false);
  assert.equal(held(), 0);
});

test('a lock that arrives after the player has left is let go', async () => {
  keepScreenAwake(true);
  keepScreenAwake(false);
  await answer();
  assert.equal(held(), 0);
});

test('two requests never overlap, so no lock is forgotten', async () => {
  keepScreenAwake(true);
  keepScreenAwake(false);
  keepScreenAwake(true);
  turn(true);
  turn(false);
  assert.equal(waiting.length, 1);
  await answer();
  assert.equal(held(), 1);
  assert.equal(waiting.length, 0);
  keepScreenAwake(false);
  assert.equal(held(), 0);
});

test('a hidden page holds nothing, and the lock comes back with the player', async () => {
  page.hidden = true;
  keepScreenAwake(true);
  assert.equal(waiting.length, 0);
  turn(false);
  await answer();
  assert.equal(held(), 1);
  turn(true);
  assert.equal(held(), 0);
  turn(false);
  await answer();
  assert.equal(held(), 1);
});

test('a lock the browser takes back is asked for again when the player returns', async () => {
  keepScreenAwake(true);
  await answer();
  await locks[0].release();
  turn(false);
  await answer();
  assert.equal(held(), 1);
});

test('a lock that is gone by the time it arrives does not count', async () => {
  keepScreenAwake(true);
  const dead = new Lock();
  await dead.release();
  waiting.shift()?.grant(dead);
  await settle();
  turn(false);
  await answer();
  assert.equal(held(), 1);
});

test('a refusal is asked about once more if the player came back meanwhile, and otherwise left at that', async () => {
  keepScreenAwake(true);
  await answer('refuse');
  assert.equal(waiting.length, 0);

  keepScreenAwake(true);
  turn(true);
  turn(false);
  await answer('refuse');
  await answer();
  assert.equal(held(), 1);
});
