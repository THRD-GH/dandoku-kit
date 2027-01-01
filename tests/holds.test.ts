/** Keys that can be set to want a hold, and the light under a finger that is holding one. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep } from './browser.ts';
import { smallPage } from './small-page.ts';

// These two are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') & typeof import('../web/taps.ts') & typeof import('../web/panels.ts') & typeof import('../web/holds.ts');
declare const log: string[];
declare const settings: { check: boolean; undo: boolean; clear: boolean };
declare let paused: boolean;

const page = await smallPage();
test.after(() => page.stop());

/** Longer than a hold, and than two quick taps. */
const A_WHILE = 600;

/** Three keys, the digits beside them, and the row in Settings below. Check wants a hold at first. */
function controls(): void {
  const { bindTap, el, holdKey, holdLetter, holdRow } = kit;
  Object.assign(window, { settings: { check: true, undo: false, clear: true }, paused: false });
  const key = (id: string, left: number, top: number) => el('button', { id, style: `left: ${left}px; top: ${top}px` }, el('b', {}, id));
  const say = (word: string) => () => void log.push(word);
  const off = () => paused;

  const check = { name: 'Check', needsHold: () => settings.check, act: say('check'), off };
  const keys = [key('check', 10, 10), key('undo', 110, 10), key('clear', 210, 10)];
  holdKey(keys[0], check);
  holdKey(keys[1], { name: 'Undo', needsHold: () => settings.undo, act: say('undo'), quick: true });
  holdKey(keys[2], { name: 'Clear', what: 'empties the cell', needsHold: () => settings.clear, act: say('clear'), twice: true });
  window.addEventListener('keydown', (e) => void (e.key.toLowerCase() === 'c' && holdLetter(e, check)));

  const pad = el('div', { style: 'position: absolute; top: 100px; width: 390px; height: 80px' }, key('1', 10, 10), key('2', 110, 10));
  const digitOf = (node: Element) => Number(node.closest('button')?.id ?? -1);
  bindTap(pad, { onTap: (digit) => void log.push(`tap ${digit}`), onLong: (digit) => void log.push(`hold ${digit}`), light: true }, digitOf);

  const row = holdRow(settings, [['check', 'Check'], ['undo', 'Undo'], ['clear', 'Clear']], say('saved'));
  row.style.cssText = 'position: absolute; top: 300px';
  document.querySelector('#app')!.append(...keys, pad, row);
}

const message = (): Promise<string> => page.run(() => document.querySelector('.toast')?.textContent ?? '');
const titles = (): Promise<string[]> => page.run(() => ['check', 'undo', 'clear'].map((id) => document.getElementById(id)!.title));
/** What has the light. */
const lit = (): Promise<string> => page.run(() => [...document.querySelectorAll('.holding')].map((it) => it.id).join());
/** Flips a switch in the row, as the player does it in Settings. */
const flip = (label: string): Promise<void> => page.run((label) => [...document.querySelectorAll<HTMLElement>('.setting button')].find((it) => it.textContent === label)!.click(), label);

test('a key that wants a hold asks for it, and the hold counts once', async () => {
  await page.open(controls);
  await page.tap('#check');
  await sleep(A_WHILE);
  assert.deepEqual([await page.log(), await message()], [[], 'Hold Check to use it.'], 'a tap');
  await page.twice('#check');
  await sleep(A_WHILE);
  assert.deepEqual(await page.log(), [], 'two quick ones');
  await page.press('#check');
  assert.deepEqual(await page.log(1), ['check'], 'a hold, with the finger still down');
  await page.lift();
  await sleep(100);
  assert.deepEqual(await page.log(), [], 'and nothing more as it lifts');
  await page.mouse('mousePressed', '#check');
  await sleep(A_WHILE);
  await page.mouse('mouseReleased', '#check');
  assert.deepEqual(await page.log(1), ['check'], 'a hold with the mouse');
});

test('a key that wants none goes off on a tap, and once if it is held', async () => {
  await page.open(controls);
  await page.tap('#undo');
  await sleep(100);
  assert.deepEqual([await page.log(1), await message()], [['undo'], '']);
  await page.press('#undo');
  await sleep(A_WHILE);
  await page.lift();
  await sleep(100);
  assert.deepEqual(await page.log(1), ['undo']);
});

test('a switch counts at once, and the title says so', async () => {
  await page.open(controls);
  assert.deepEqual(await titles(), ['Check (hold)', 'Undo', 'Clear (hold): empties the cell']);
  for (const label of ['Check', 'Undo']) await flip(label);
  assert.deepEqual(await page.log(2), ['saved', 'saved']);
  assert.deepEqual(await page.run(() => settings), { check: false, undo: true, clear: true });
  assert.deepEqual(await titles(), ['Check', 'Undo (hold)', 'Clear (hold): empties the cell']);
  await page.tap('#check');
  assert.deepEqual(await page.log(1), ['check']);
  await page.tap('#undo');
  await sleep(100);
  assert.deepEqual([await page.log(), await message()], [[], 'Hold Undo to use it.']);
  await flip('Check');
  await page.log(1);
  await page.tap('#check');
  await sleep(100);
  assert.deepEqual([await page.log(), await message()], [[], 'Hold Check to use it.'], 'and back');
});

test('two quick taps do as well where the game wants that', async () => {
  await page.open(controls);
  await page.tap('#clear');
  await sleep(A_WHILE);
  assert.deepEqual([await page.log(), await message()], [[], 'Hold Clear, or tap it twice, to use it.']);
  await page.twice('#clear');
  await sleep(A_WHILE);
  assert.deepEqual(await page.log(), ['clear']);
  await flip('Clear');
  await page.log(1);
  await page.twice('#clear');
  await sleep(A_WHILE);
  assert.deepEqual(await page.log(), ['clear', 'clear'], 'and are two taps once it wants no hold');
});

test('a key that is off or disabled does nothing and says nothing', async () => {
  await page.open(controls);
  await page.run(() => {
    paused = true;
    for (const id of ['undo', 'clear']) document.querySelector<HTMLButtonElement>(`#${id}`)!.disabled = true;
  });
  for (const key of ['#check', '#undo', '#clear']) {
    await page.tap(key);
    await page.press(key);
    await sleep(100);
    assert.equal(await lit(), '', `no light on ${key}`);
    await sleep(A_WHILE);
    await page.lift();
  }
  await page.key('c', true);
  assert.deepEqual([await page.log(), await message()], [[], '']);
  await page.run(() => void (paused = false));
  await page.press('#check');
  assert.deepEqual(await page.log(1), ['check'], 'once the pause is over');
  await page.lift();
});

test('on the keyboard it is Shift', async () => {
  await page.open(controls);
  await page.key('c');
  assert.deepEqual([await page.log(), await message()], [[], 'Check needs Shift+C.']);
  await page.key('C', true);
  assert.deepEqual(await page.log(1), ['check']);
  await flip('Check');
  await page.log(1);
  await page.key('c');
  assert.deepEqual(await page.log(1), ['check'], 'and the letter alone once it wants no hold');
  await page.run(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', repeat: true })));
  assert.deepEqual(await page.log(), [], 'a letter that stays down counts once');
});

test('the light is on for as long as the hold is under way', async () => {
  await page.open(controls);
  await page.press('#check');
  assert.equal(await lit(), 'check', 'as the finger lands');
  await sleep(A_WHILE);
  assert.deepEqual([await lit(), await page.log()], ['', ['check']], 'out as the hold goes off, with the finger still down');
  await page.lift();

  await page.tap('#check');
  assert.equal(await lit(), '', 'out after a tap');
  await page.press('#undo');
  assert.equal(await lit(), '', 'a key that wants no hold has none');
  await page.lift();
  await page.log(1);

  const { x, y } = await page.find('#check');
  await page.press({ x, y });
  await page.slide({ x: x + 6, y });
  assert.equal(await lit(), 'check', 'a finger that rolls a little is still on it');
  await page.slide({ x: x + 60, y });
  assert.equal(await lit(), '', 'beside the key it would do nothing');
  await sleep(A_WHILE);
  await page.lift();
  assert.deepEqual(await page.log(), []);

  await page.press('#check');
  await page.cancel();
  assert.equal(await lit(), '', 'the phone has taken the finger away');

  await page.mouse('mousePressed', '#check');
  assert.equal(await lit(), 'check', 'the mouse has it too');
  await page.mouse('mouseMoved', { x, y: y + 200 });
  assert.equal(await lit(), '', 'until it leaves the key');
  await page.mouse('mouseReleased', { x, y: y + 200 });
});

test('of several parts the one under the finger has the light', async () => {
  await page.open(controls);
  await page.press('#\\31');
  assert.equal(await lit(), '1');
  await page.press('#\\32', 1);
  assert.equal(await lit(), '2', 'another finger on the same keys ends the hold of the first');
  await sleep(A_WHILE);
  assert.equal(await lit(), '');
  await page.lift(1);
  await page.lift();
  assert.deepEqual(await page.log(), ['hold 2']);
  await page.run(() => kit.screenChanged());
  await page.press('#check');
  assert.equal(await lit(), 'check');
  await page.run(() => kit.screenChanged());
  assert.equal(await lit(), '', 'on a page that is gone nothing is held');
  await page.lift();
});
