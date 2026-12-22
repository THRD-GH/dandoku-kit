/** The parts that need no browser. The notice itself is tried in the real games, in browser.ts. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { differs, updateFrom } from '../web/updates.ts';

/** What the browser gives a page for its worker. `look` is what update() does. */
function registration(look: (it: { found: () => void }) => Promise<void> | void, now: { installing?: object; waiting?: object } = {}) {
  const events = new EventTarget();
  return Object.assign(events, {
    installing: null,
    waiting: null,
    ...now,
    update: async () => look({ found: () => events.dispatchEvent(new Event('updatefound')) }),
  }) as unknown as ServiceWorkerRegistration;
}

test('no worker, nothing to update', async () => {
  assert.equal(await updateFrom(undefined), 'none');
});

test('a worker that finds nothing is the latest', async () => {
  assert.equal(await updateFrom(registration(() => {})), 'current');
});

test('a new worker counts however far it has got', async () => {
  assert.equal(await updateFrom(registration(({ found }) => found())), 'updating');
  assert.equal(await updateFrom(registration(() => {}, { installing: {} })), 'updating');
  assert.equal(await updateFrom(registration(() => {}, { waiting: {} })), 'updating');
});

test('a site that cannot be reached is not taken for good news', async () => {
  assert.equal(await updateFrom(registration(() => Promise.reject(new TypeError('offline')))), 'offline');
});

test('neither is one that never answers', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const result = updateFrom(registration(() => new Promise(() => {})));
  await Promise.resolve();
  t.mock.timers.tick(10_000);
  assert.equal(await result, 'offline');
});

test('a page is known by the files it is built from', () => {
  const served = '<link rel="stylesheet" href="./assets/index-AAA.css"><script type="module" src="./assets/index-ZZZ.js"></script>';
  const running = '<script type="module" src="http://localhost:4175/assets/index-ZZZ.js"></script><link href="http://localhost:4175/assets/index-AAA.css">';
  assert.equal(differs(served, running), false, 'in any order, and with the whole address or without');
  assert.equal(differs(served.replace('ZZZ', 'YYY'), running), true, 'new code');
  assert.equal(differs(served.replace('AAA', 'BBB'), running), true, 'a new stylesheet');
  assert.equal(differs(served, `${running}<link rel="modulepreload" href="./assets/guide-CCC.js">`), false, 'what was loaded later does not count');
});
