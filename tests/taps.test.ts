import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep } from './browser.ts';
import { smallPage } from './small-page.ts';

// These two are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') & typeof import('../web/taps.ts');
declare const log: string[];

const page = await smallPage();
test.after(() => page.stop());

/** Longer than a hold, a double tap and the wait after a change of page. */
const A_WHILE = 600;

/** Three keys with a gap between them, as on a keypad, and other controls below. The last are three keys for a hurry. */
function controls(): void {
  const { bindTap, el } = kit;
  const app = document.querySelector('#app')!;
  const key = (id: string, left: number, top: number) => el('button', { id, style: `left: ${left}px; top: ${top}px` }, id);
  const say = (word: string) => (index: number) => void log.push(`${word} ${index}`);

  const pad = el('div', { style: 'position: absolute; width: 390px; height: 80px' }, key('key1', 10, 10), key('key2', 110, 10), key('key3', 210, 10));
  const keyOf = (node: Element) => Number(node.closest('button')?.id.at(-1) ?? -1);
  bindTap(pad, { onTap: say('tap'), onLong: say('hold'), onDouble: say('double') }, keyOf);

  const hint = key('hint', 10, 100);
  bindTap(hint, { onTap: say('tap'), onLong: say('hold'), doubleTap: false });
  const undo = key('undo', 110, 100);
  bindTap(undo, { onTap: say('tap'), onLong: say('hold'), doubleTap: () => undo.dataset.quick === 'yes' });
  const clock = key('clock', 210, 100);
  bindTap(clock, { onTap: say('tap') });
  app.append(pad, hint, undo, clock);

  const typed = el('div', { style: 'position: absolute; top: 440px; width: 390px; height: 80px' }, key('type1', 10, 10), key('type2', 110, 10), key('type3', 210, 10));
  bindTap(typed, { onTap: say('type'), onLong: say('hold'), onDouble: say('double'), quick: true }, keyOf);
  app.append(typed);

  // A grid where a tap only picks a cell, and one where it plays a card.
  for (const [name, top] of [['pick', 200], ['play', 320]] as const) {
    const cells = [1, 2, 3].map((n) => el('i', { id: `${name}${n}`, style: `position: absolute; left: ${(n - 1) * 100}px; width: 100px; height: 100px; background: #ddd` }));
    const grid = el('div', { style: `position: absolute; top: ${top}px; width: 300px; height: 100px; touch-action: none` }, ...cells);
    const cellOf = (node: Element) => Number(node.closest('i')?.id.at(-1) ?? -1);
    bindTap(grid, { onTap: say(name), forgiveDrift: true, ...(name === 'pick' && { tapOnDown: true, onLong: say('hold') }) }, cellOf);
    app.append(grid);
  }
}

test('a tap counts once, whatever makes it', async () => {
  await page.open(controls);
  await page.tap('#key1');
  await sleep(200);
  assert.deepEqual(await page.log(1), ['tap 1'], 'a finger');
  await page.click('#key2');
  await sleep(200);
  assert.deepEqual(await page.log(1), ['tap 2'], 'a mouse');
  for (const key of ['Enter', ' ']) {
    await page.run(() => document.querySelector<HTMLElement>('#key3')!.focus());
    await page.key(key);
    assert.deepEqual(await page.log(1), ['tap 3'], `the key "${key}"`);
  }
  await page.run(() => document.querySelector<HTMLElement>('#clock')!.click());
  assert.deepEqual(await page.log(1), ['tap 0'], 'a screen reader');
  await page.click('#key1', { button: 'right' });
  assert.deepEqual(await page.log(), [], 'the right mouse button is no tap');
});

test('two quick taps are a double tap if both are on the same thing', async () => {
  await page.open(controls);
  await page.twice('#key1');
  assert.deepEqual(await page.log(3), ['tap 1', 'tap 1', 'double 1']);
  await page.tap('#key1');
  assert.deepEqual(await page.log(1), ['tap 1'], 'the third is one of its own');

  await sleep(A_WHILE);
  await page.twice('#key1', '#key2');
  assert.deepEqual(await page.log(2), ['tap 1', 'tap 2'], 'two digits in a hurry');

  await sleep(A_WHILE);
  await page.tap('#key3');
  await sleep(A_WHILE);
  await page.tap('#key3');
  assert.deepEqual(await page.log(2), ['tap 3', 'tap 3'], 'too slow for a double tap');

  // The browser calls this one a double click, and does so by its own count.
  await sleep(A_WHILE);
  await page.click('#key2');
  await sleep(A_WHILE);
  await page.click('#key2', { clickCount: 2 });
  assert.deepEqual(await page.log(3), ['tap 2', 'tap 2', 'double 2'], 'a slow double click with the mouse');
});

test('a tool that asks for a hold is not set off by two quick taps', async () => {
  await page.open(controls);
  const twice = async (where: string): Promise<string[]> => {
    await page.twice(where);
    await sleep(A_WHILE);
    return page.log();
  };
  assert.deepEqual(await twice('#hint'), ['tap 0', 'tap 0']);
  assert.deepEqual(await twice('#undo'), ['tap 0', 'tap 0']);
  await page.run(() => void (document.querySelector<HTMLElement>('#undo')!.dataset.quick = 'yes'));
  assert.deepEqual(await twice('#undo'), ['tap 0', 'tap 0', 'hold 0'], 'once the setting allows it');
});

test('a hold counts once, and lifting the finger adds nothing', async () => {
  await page.open(controls);
  await page.press('#key1');
  assert.deepEqual(await page.log(1), ['hold 1'], 'while the finger is down');
  await page.lift();
  await page.tap('#key1');
  assert.deepEqual(await page.log(1), ['tap 1'], 'the next tap is no double tap');

  await page.press('#clock');
  await sleep(A_WHILE);
  await page.lift();
  assert.deepEqual(await page.log(1), ['tap 0'], 'where a hold means nothing, a slow tap is a tap');

  await page.mouse('mousePressed', '#hint');
  await page.mouse('mouseMoved', { x: 300, y: 600 }, { buttons: 1 });
  await sleep(A_WHILE);
  await page.mouse('mouseReleased', { x: 300, y: 600 });
  assert.deepEqual(await page.log(), [], 'a mouse that left the tool');
});

test('a finger that slides', async () => {
  await page.open(controls);
  await page.press('#play1');
  await page.slide('#play2');
  await page.lift();
  assert.deepEqual(await page.log(1), ['play 1'], 'quickly: a hurried tap, and it means where it began');

  await page.press('#play1');
  await sleep(A_WHILE);
  await page.slide('#play3');
  await page.lift();
  assert.deepEqual(await page.log(1), ['play 3'], 'held and then moved: it means where it has come to');

  await page.press('#play1');
  await sleep(A_WHILE);
  await page.slide({ x: 150, y: 700 });
  await page.lift();
  assert.deepEqual(await page.log(), [], 'held and moved off the grid: nothing');

  // With a mouse the browser says where it lifted.
  await page.mouse('mousePressed', '#play1');
  await page.mouse('mouseReleased', '#play2');
  assert.deepEqual(await page.log(1), ['play 2']);
  await page.mouse('mousePressed', '#key1');
  await page.mouse('mouseReleased', '#key2');
  assert.deepEqual(await page.log(), [], 'off a key is the way to take the press back');
  await page.mouse('mousePressed', '#key1');
  await page.mouse('mouseReleased', { x: 100, y: 40 });
  assert.deepEqual(await page.log(1), ['tap 1'], 'on the gap beside the key');

  // The browser takes it for a scroll and takes the press away.
  await page.press('#key1');
  await page.slide({ x: 50, y: 120 });
  await page.slide({ x: 50, y: 200 });
  await sleep(A_WHILE);
  await page.lift();
  assert.deepEqual(await page.log(), []);
});

test('a hold counts only where the finger still is', async () => {
  await page.open(controls);
  // The grid keeps the browser from taking the finger for a scroll.
  await page.press('#pick1');
  await page.slide('#pick2');
  await sleep(A_WHILE);
  await page.lift();
  assert.deepEqual(await page.log(1), ['pick 1'], 'slid to the next cell and stayed there');

  await page.press({ x: 30, y: 250 });
  await page.slide({ x: 45, y: 250 });
  assert.deepEqual(await page.log(2), ['pick 1', 'hold 1'], 'rolled a little, on the same cell');
  await page.lift();
});

test('one press is one tap, also in browsers that tell it another way', async () => {
  await page.open(controls);
  // VoiceOver on an iPhone sends all that a finger does, and straight after it a click like
  // that of a key. So a key makes it here. One from a script would not be the browser's own.
  await page.run(() => {
    const key = document.getElementById('key1')!;
    const { x, y } = key.getBoundingClientRect();
    const finger = { bubbles: true, cancelable: true, clientX: x + 5, clientY: y + 5, pointerId: 7, pointerType: 'touch', isPrimary: true };
    key.addEventListener('keypress', () => { for (const type of ['pointerdown', 'pointerup']) key.dispatchEvent(new PointerEvent(type, finger)); });
    window.addEventListener('click', (e) => log.push(`click ${e.detail}, trusted: ${e.isTrusted}`), true);
    key.focus();
  });
  await page.key('Enter');
  await sleep(200);
  assert.deepEqual(await page.log(2), ['tap 1', 'click 0, trusted: true'], 'VoiceOver');

  // Safari and Firefox date a click from when they send it, and a busy page gets it late.
  await page.open(controls);
  await page.run(() => {
    const { get } = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp')!;
    Object.defineProperty(Event.prototype, 'timeStamp', { get(this: Event) { return this.type === 'click' ? performance.now() : get!.call(this); } });
    document.getElementById('key2')!.addEventListener('pointerup', () => { for (const end = performance.now() + 1200; performance.now() < end; ); });
  });
  await page.tap('#key2');
  await sleep(300);
  assert.deepEqual(await page.log(1), ['tap 2'], 'a page that was busy as the finger lifted');
});

test('what the game presses itself always counts', async () => {
  await page.open(controls);
  await page.run(() => {
    // While the finger is still on its way up from another control.
    document.getElementById('clock')!.addEventListener('pointerup', () => document.getElementById('key3')!.click());
  });
  await page.tap('#clock');
  await sleep(200);
  assert.deepEqual(await page.log(2), ['tap 0', 'tap 3']);
});

test('two fingers on one control', async () => {
  await page.open(controls);
  await page.press('#key1', 1);
  await page.press('#key3', 2);
  await page.lift(1);
  await page.lift(2);
  assert.deepEqual(await page.log(2), ['tap 1', 'tap 3'], 'two thumbs, the second down before the first has lifted');

  await page.press('#key1', 1);
  await page.press('#key3', 2);
  await sleep(A_WHILE);
  assert.deepEqual(await page.log(1), ['hold 3'], 'only the second can hold');
  await page.lift(2);
  await page.lift(1);
  assert.deepEqual(await page.log(), [], 'a thumb that only rests on a key does nothing');

  await page.press('#play1', 1);
  await page.press('#play2', 2);
  await page.lift(2);
  // Long enough for a slow computer to notice as well.
  await sleep(2 * A_WHILE);
  await page.lift(1);
  assert.deepEqual(await page.log(1), ['play 2'], 'nor on a card');

  await page.press('#pick1', 1);
  assert.deepEqual(await page.log(1), ['pick 1'], 'picked as the finger lands');
  await page.press('#pick3', 2);
  await page.lift(1);
  await page.lift(2);
  assert.deepEqual(await page.log(1), ['pick 3'], 'the cell pressed last stays picked');
});

test('keys that are typed on in a hurry', async () => {
  await page.open(controls);
  const flick = async (where: string, dx: number, dy: number): Promise<string[]> => {
    const { x, y } = await page.find(where);
    await page.press(where);
    for (const part of [0.3, 0.6, 1]) await page.slide({ x: x + part * dx, y: y + part * dy });
    await page.lift();
    await sleep(A_WHILE);
    return page.log();
  };
  assert.deepEqual(await flick('#key1', 0, 20), [], 'on other keys the browser takes a short slide for a scroll, and the press away');
  for (const [dx, dy] of [[0, 20], [0, -20], [20, 0], [-20, 0]]) assert.deepEqual(await flick('#type2', dx, dy), ['type 2'], `slid ${dx}, ${dy} as it lifted`);
  assert.deepEqual(await flick('#type1', 100, 0), [], 'a swipe to the next key');
  assert.deepEqual(await flick('#type1', 30, 150), [], 'a swipe away from the keys');

  // With the mouse, off a key is still the way to take a press back.
  await page.mouse('mousePressed', '#type1');
  await page.mouse('mouseReleased', '#type2');
  assert.deepEqual(await page.log(), []);
});

test('two thumbs that type in a hurry', async () => {
  await page.open(controls);
  await page.press('#type1', 1);
  await page.press('#pick2', 2);
  assert.deepEqual(await page.log(2), ['type 1', 'pick 2'], 'the digit first, although its finger is still down when the next cell is picked');
  await page.lift(1);
  await page.lift(2);
  await sleep(A_WHILE);
  assert.deepEqual(await page.log(), [], 'and only once, with no hold after it');

  await page.press('#type1', 1);
  await page.press('#type3', 2);
  await page.lift(2);
  await page.lift(1);
  assert.deepEqual(await page.log(2), ['type 1', 'type 3'], 'in the order they came down, whichever lifts first');

  await page.press('#type1', 1);
  assert.deepEqual(await page.log(1), ['hold 1']);
  await page.press('#pick3', 2);
  await page.lift(2);
  await page.lift(1);
  assert.deepEqual(await page.log(1), ['pick 3'], 'a hold that has gone off is no tap as well');

  // Elsewhere two fingers are how a page is made larger, and that must press nothing.
  await page.press('#clock', 1);
  await page.press({ x: 200, y: 700 }, 2);
  assert.deepEqual(await page.log(), [], 'on any other control nothing counts before the finger lifts');
  await page.cancel();
});

test('a card that is drawn anew under the finger', async () => {
  // A hand of cards. Playing one on the table closes the gap, so every card after it moves up.
  await page.open(() => {
    const { bindTap, el } = kit;
    const hand = [1, 2, 3, 4];
    const row = el('div', { style: 'position: absolute; top: 200px; width: 390px; height: 80px' });
    const table = el('div', { id: 'table', style: 'position: absolute; top: 20px; width: 390px; height: 100px; background: #ddd' });
    const draw = () => row.replaceChildren(...hand.map((card, i) => el('button', { id: `card${card}`, 'data-card': card, style: `left: ${10 + i * 90}px; top: 10px` }, `${card}`)));
    bindTap(row, { onTap: (card) => void log.push(`card ${card}`), quick: true }, (node) => Number(node.closest('button')?.dataset.card ?? -1));
    bindTap(table, { onTap: () => { log.push(`played ${hand.shift()}`); draw(); }, quick: true });
    draw();
    document.querySelector('#app')!.append(row, table);
  });
  await page.press('#table', 1);
  await page.press('#card3', 2);
  await page.lift(1);
  await page.lift(2);
  assert.deepEqual(await page.log(2), ['played 1', 'card 3'], 'the card the finger came down on, wherever it is by now');
});

/** A page with one button. Pressing it brings up another page, with a button and a field in the same places. */
function twoPages(how: 'tap' | 'click', busy = 0): void {
  const { bindTap, el, screenChanged } = kit;
  const app = document.querySelector('#app')!;
  const next = (): void => {
    log.push('next');
    // A slow phone, with a lot to draw.
    for (const end = performance.now() + busy; performance.now() < end; );
    const here = el('button', { id: 'here', style: 'left: 100px; top: 300px' }, 'here');
    const other = el('button', { id: 'other', style: 'left: 100px; top: 500px' }, 'other');
    const field = el('input', { id: 'field', style: 'left: 185px; top: 300px' });
    const key = el('button', { id: 'key', style: 'left: 15px; top: 300px' }, 'key');
    for (const button of [here, other]) button.addEventListener('click', () => log.push(button.id));
    bindTap(key, { onTap: () => log.push('key'), onLong: () => log.push('hold') });
    app.replaceChildren(here, other, field, key);
    screenChanged();
  };
  Object.assign(window, { next });
  const start = el('button', { id: 'start', style: 'left: 10px; top: 290px; width: 260px; height: 80px' }, 'start');
  if (how === 'tap') bindTap(start, { onTap: next, onLong: next });
  else start.addEventListener('click', next);
  app.replaceChildren(start);
}
const HERE = { x: 140, y: 330 };
const FIELD = { x: 225, y: 330 };
const KEY = { x: 55, y: 330 };
const focused = (): Promise<string> => page.run(() => document.activeElement?.id ?? '');

for (const how of ['tap', 'click'] as const) {
  test(`a ${how} that brings up another page presses nothing on it`, async () => {
    for (const where of [HERE, FIELD, KEY]) {
      await page.open(twoPages, how);
      await page.twice(where);
      await sleep(200);
      assert.deepEqual(await page.log(1), ['next'], 'not with a second tap in the same place either');
      assert.equal(await focused(), '', 'and the field does not take the keyboard');
    }
    await sleep(A_WHILE);
    await page.tap(KEY);
    await page.tap(HERE);
    assert.deepEqual(await page.log(2), ['key', 'here'], 'after that they answer');
  });
}

test('a press in another place answers at once', async () => {
  await page.open(twoPages, 'tap');
  await page.tap(HERE);
  await page.tap('#other');
  assert.deepEqual(await page.log(2), ['next', 'other']);

  // The same with a mouse, which sends its events in another order.
  await page.open(twoPages, 'click');
  await page.click(FIELD);
  await page.click(FIELD, { clickCount: 2 });
  assert.equal(await focused(), '');
  await page.click('#other');
  assert.deepEqual(await page.log(2), ['next', 'other']);
});

test('a hold that brings up another page presses nothing on it', async () => {
  await page.open(twoPages, 'tap');
  await page.press(HERE);
  assert.deepEqual(await page.log(1), ['next'], 'while the finger is down');
  await page.lift();
  await sleep(200);
  assert.deepEqual(await page.log(), []);
});

test('a hold that takes its own control away, as on a pause screen, presses nothing behind it', async () => {
  await page.open(twoPages, 'tap');
  await page.run(() => {
    (window as unknown as { next: () => void }).next();
    const pause = kit.el('div', { style: 'position: fixed; inset: 0; background: white' });
    kit.bindTap(pause, { onLong: () => (log.push('on'), pause.remove()) });
    document.body.append(pause);
  });
  await sleep(A_WHILE);
  await page.press(HERE);
  assert.deepEqual(await page.log(2), ['next', 'on'], 'while the finger is down');
  await page.lift();
  await sleep(200);
  assert.deepEqual(await page.log(), []);
  await page.tap(HERE);
  assert.deepEqual(await page.log(1), ['here'], 'and the next tap there answers');
});

test('a finger that was down when the page changed presses nothing', async () => {
  for (const where of [HERE, FIELD, KEY]) {
    await page.open(twoPages, 'tap');
    // Beside the button, so that nothing of the page before is waiting for the finger.
    await page.press({ x: 330, y: 330 });
    await page.run(() => (window as unknown as { next: () => void }).next());
    await page.slide(where);
    await page.lift();
    await sleep(200);
    assert.deepEqual(await page.log(1), ['next']);
  }
});

test('on a slow phone, a tap from before the page changed presses nothing, wherever it is', async () => {
  await page.open(twoPages, 'tap', 700);
  // Not awaited: the page is busy, and only hears of the second tap afterwards.
  const first = page.tap(HERE);
  await sleep(200);
  await Promise.all([first, page.tap({ x: 140, y: 530 })]);
  await sleep(200);
  assert.deepEqual(await page.log(1), ['next']);
  await page.tap('#other');
  assert.deepEqual(await page.log(1), ['other'], 'and the next one answers');
});

test('after a key every press answers at once', async () => {
  await page.open(twoPages, 'click');
  await page.run(() => document.querySelector<HTMLElement>('#start')!.focus());
  await page.key('Enter');
  await page.tap(HERE);
  assert.deepEqual(await page.log(2), ['next', 'here']);
});
