/**
 * Fingers that slide as they lift, and buttons nothing special has been done for. What is
 * bound with `bindTap` has its other tests in taps.test.ts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep } from './browser.ts';
import { WAYS, smallPage } from './small-page.ts';

// These two are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') & typeof import('../web/taps.ts');
declare const log: string[];

const page = await smallPage();
test.after(() => page.stop());

/** Longer than a hold, a double tap and the wait after a change of page. */
const A_WHILE = 600;

/**
 * Buttons as most of a game has them, and nothing is said about how a finger may move on
 * them: two and a switch that listen for a click, and one for a tap and a hold. The page
 * keeps to its window, or it has to scroll, or a list with the buttons in it has to.
 */
function buttons(place: 'short' | 'long page' | 'long list'): void {
  const { bindTap, el } = kit;
  const button = (id: string, left: number) => el('button', { id, style: `left: ${left}px; top: 300px` }, el('b', {}, id));
  const all = [button('check', 10), button('new', 110), button('hint', 210)];
  for (const node of all.slice(0, 2)) node.addEventListener('click', () => log.push(node.id));
  bindTap(all[2], { onTap: () => log.push('hint'), onLong: () => log.push('hold'), doubleTap: false });
  const row = el('div', { id: 'row', role: 'switch', style: 'position: absolute; left: 10px; top: 450px; width: 280px; height: 60px' }, el('b', {}, 'row'));
  row.addEventListener('click', () => log.push('row'));
  const box = el('div', { id: 'box', style: place === 'long list' ? 'position: fixed; inset: 0; overflow: auto' : '' }, ...all, row);
  if (place !== 'short') box.append(el('div', { style: 'height: 2000px' }));
  document.querySelector('#app')!.append(box);
}
const scrolled = (): Promise<number> => page.run(() => window.scrollY + document.querySelector('#box')!.scrollTop);

test('a finger may slide on any button where nothing scrolls', async () => {
  await page.open(buttons, 'short');
  for (const id of ['check', 'hint']) {
    for (const [dx, dy] of WAYS) assert.deepEqual(await page.flick(`#${id}`, dx, dy), [id], `${id}, slid ${dx}, ${dy} as it lifted`);
    assert.deepEqual(await page.flick(`#${id}`, 0, 5), [id], 'too little for the browser to notice');
    assert.deepEqual(await page.flick(`#${id}`, 0, 120), [], 'a swipe');
    assert.deepEqual(await page.flick(`#${id}`, 60, 0), [], 'a swipe to the button beside it');
    await page.tap(`#${id}`);
    await page.click(`#${id}`);
    await page.run((id) => document.getElementById(id)!.focus(), id);
    await sleep(100);
    await page.key('Enter');
    await page.run((id) => document.getElementById(id)!.click(), id);
    await sleep(100);
    assert.deepEqual(await page.log(4), [id, id, id, id], 'one press each with a still finger, the mouse, a key and from a script');
  }
  for (const [dx, dy] of WAYS) assert.deepEqual(await page.flick('#row', dx, dy), ['row'], `a switch in a list of settings, slid ${dx}, ${dy}`);
  await page.tap('#row');
  assert.deepEqual(await page.log(1), ['row']);
  await page.run(() => void (document.querySelector<HTMLButtonElement>('#check')!.disabled = true));
  assert.deepEqual(await page.flick('#check', 0, 20), [], 'one that is switched off');
});

test('a finger may slide on a link, and it is followed once', async () => {
  await page.open(() => {
    document.querySelector('#app')!.append(kit.el('a', { id: 'link', href: '#there', style: 'position: absolute; left: 100px; top: 300px; line-height: 40px' }, 'More games'));
    window.addEventListener('hashchange', () => log.push(location.hash));
  });
  for (const [dx, dy] of [[0, 0], ...WAYS]) {
    assert.deepEqual(await page.flick('#link', dx, dy), ['#there'], `slid ${dx}, ${dy}`);
    await page.run(() => history.replaceState(null, '', '#'));
  }
  assert.deepEqual(await page.flick('#link', 0, 120), [], 'a swipe');
});

test('where something scrolls, a finger that goes that way pulls it', async () => {
  for (const place of ['long page', 'long list'] as const) {
    await page.open(buttons, place);
    for (const id of ['check', 'hint']) {
      const before = await scrolled();
      assert.deepEqual(await page.flick(`#${id}`, 0, -24, A_WHILE), [], `${id} on a ${place}`);
      assert.ok((await scrolled()) > before, `${id} on a ${place}: it has moved`);
      assert.deepEqual(await page.flick(`#${id}`, 20, 5), [id], `${id} on a ${place}, to the side, where it cannot scroll`);
      assert.deepEqual(await page.flick(`#${id}`, -30, -20, A_WHILE), [], `${id} on a ${place}, to the side and up`);

      // To the side, then up and back again, so that it lifts beside where it came down.
      const { x, y } = await page.find(`#${id}`);
      await page.press(`#${id}`);
      for (const [dx, dy] of [[8, 0], [16, 0], [16, -30], [16, -60], [16, -30], [16, 0]]) await page.slide({ x: x + dx, y: y + dy });
      await page.lift();
      await sleep(A_WHILE);
      assert.deepEqual(await page.log(), [], `${id} on a ${place}, there and back`);
    }
  }
});

test('a hold counts also if the finger slides a little', async () => {
  await page.open(buttons, 'short');
  const { x, y } = await page.find('#hint');
  await page.press('#hint');
  await page.slide({ x, y: y + 16 });
  assert.deepEqual(await page.log(1), ['hold'], 'while the finger is down');
  await page.lift();
  await sleep(100);
  assert.deepEqual(await page.log(), []);

  await page.press('#hint');
  await page.slide({ x, y: y + 16 });
  await page.slide({ x, y: y + 200 });
  await sleep(2 * A_WHILE);
  await page.lift();
  await sleep(100);
  assert.deepEqual(await page.log(), [], 'not once it has left the button');
});

test('two fingers on buttons that listen for a click', async () => {
  await page.open(buttons, 'short');
  await page.press('#check', 1);
  await page.press('#new', 2);
  await page.lift(1);
  await page.lift(2);
  await sleep(100);
  assert.deepEqual(await page.log(2), ['check', 'new'], 'the second down before the first has lifted, for which the browser sends no click');

  await page.press('#check', 1);
  await sleep(A_WHILE);
  await page.press('#new', 2);
  await page.lift(2);
  await page.lift(1);
  await sleep(100);
  assert.deepEqual(await page.log(1), ['new'], 'a thumb that only rests on a button does nothing');

  await page.press('#check', 1);
  await page.press({ x: 200, y: 500 }, 2);
  for (const y of [520, 540, 560]) await page.slide({ x: 200, y }, 2);
  await page.lift(2);
  await page.lift(1);
  await sleep(100);
  assert.deepEqual(await page.log(), [], 'two fingers that make the page larger');
});

test('a press that is over before the finger lifts is not given back', async () => {
  await page.open(buttons, 'short');
  for (const id of ['check', 'hint']) {
    const { x, y } = await page.find(`#${id}`);
    await page.press(`#${id}`);
    await page.slide({ x, y: y + 20 });
    await page.cancel();
    await sleep(100);
    assert.deepEqual(await page.log(), [], 'the phone has taken the finger for itself');

    await page.press(`#${id}`);
    await page.slide({ x, y: y + 20 });
    await page.run(() => kit.screenChanged());
    await page.lift();
    await sleep(100);
    assert.deepEqual(await page.log(), [], 'another page has come up');
    await sleep(A_WHILE);
  }

  // It changes the page itself. Then a second tap in the same place presses nothing on the new one.
  for (const id of ['check', 'hint']) {
    await page.run((id) => {
      const once = { once: true, capture: true };
      for (const type of ['click', 'touchend']) document.getElementById(id)!.addEventListener(type, () => setTimeout(() => kit.screenChanged()), once);
    }, id);
    assert.deepEqual(await page.flick(`#${id}`, 0, 20, 20), [id]);
    await page.tap(`#${id}`);
    await sleep(100);
    assert.deepEqual(await page.log(), []);
    await sleep(A_WHILE);
  }
});
