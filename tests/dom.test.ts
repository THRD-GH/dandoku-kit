import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStamp, el, formatDate, formatTime, many, shortTime, timeAgo } from '../web/dom.ts';

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

test('an element gets its attributes and its children', () => {
  // As much of an element as el() uses.
  const made = (tag: string) => ({
    tag,
    className: '',
    textContent: '',
    attributes: {} as Record<string, string>,
    children: [] as unknown[],
    setAttribute(name: string, value: string) {
      this.attributes[name] = value;
    },
    append(child: unknown) {
      this.children.push(child);
    },
  });
  Object.defineProperty(globalThis, 'document', { value: { createElement: made }, configurable: true });
  const label = el('span', { text: 'Later' });
  const node = el('button', { class: 'btn', type: 'button', disabled: true, hidden: false, title: undefined, tabindex: 0 }, label, 'now', null, false, undefined) as unknown as ReturnType<typeof made>;
  assert.equal(node.className, 'btn');
  assert.deepEqual(node.attributes, { type: 'button', disabled: '', tabindex: '0' });
  assert.deepEqual(node.children, [label, 'now']);
  assert.equal(label.textContent, 'Later');
});

test('times read the way a clock does', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(249_900), '04:09');
  assert.equal(formatTime(HOUR + 4 * MINUTE + 9 * SECOND), '1:04:09');
  assert.equal(shortTime(20_400), '20s');
  assert.equal(shortTime(65 * SECOND), '1:05');
});

test('how long ago, in hours, days, weeks and months', () => {
  const now = new Date(2026, 11, 22, 12).getTime();
  const ago = (ms: number): string => timeAgo(now - ms, now);
  assert.equal(ago(44 * MINUTE), 'just now');
  assert.equal(ago(-5 * MINUTE), 'just now', 'a clock that was put back');
  assert.equal(ago(46 * MINUTE), '1 hour ago');
  assert.equal(ago(5 * HOUR), '5 hours ago');
  assert.equal(ago(DAY), 'yesterday');
  assert.equal(ago(3 * DAY), '3 days ago');
  assert.equal(ago(8 * DAY), '1 week ago');
  assert.equal(ago(40 * DAY), '1 month ago');
  assert.equal(ago(400 * DAY), formatDate(now - 400 * DAY));
  assert.equal(formatDate(now), '2026-12-22');
});

test('counts read like English', () => {
  assert.equal(many(1, 'puzzle'), '1 puzzle');
  assert.equal(many(0, 'puzzle'), '0 puzzles');
  assert.equal(many(2, 'match', 'matches'), '2 matches');
});

test('the build stamp shows the commit, and its time as it is if that cannot be read', () => {
  Object.assign(globalThis, { __BUILD_COMMIT__: 'abc1234', __BUILD_TIME__: '2026-12-22T14:48:15Z' });
  assert.match(buildStamp(), /^build abc1234 · .*2026/);
  Object.assign(globalThis, { __BUILD_TIME__: 'no time' });
  assert.equal(buildStamp(), 'build abc1234 · no time');
});
