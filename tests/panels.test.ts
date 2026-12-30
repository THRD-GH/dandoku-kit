import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { sleep, until } from './browser.ts';
import { smallPage } from './small-page.ts';

// These two are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') & typeof import('../web/taps.ts') & typeof import('../web/panels.ts');
declare const log: string[];

const page = await smallPage();
test.after(() => page.stop());

/** Longer than a second tap in the same place is waited for. */
const A_WHILE = 600;
/** Longer than a panel that has to be read is guarded, also where it takes a while to be drawn. */
const READ = 1200;

/**
 * A page that is full of things to press by mistake, and `ask(name, options)` to open a
 * panel over it. The panel lies over `under`, and beside it are `beside` and `field`.
 */
function pageWithPanels(): void {
  const { bindTap, closeTopOverlay, el, onOverlayClose, onOverlayOpen, openOverlay } = kit;
  const app = document.querySelector('#app')!;
  const button = (id: string, left: number, top: number, press: () => void) => {
    const node = el('button', { id, style: `left: ${left}px; top: ${top}px` }, id);
    node.addEventListener('click', press);
    return node;
  };
  const say = (word: string) => () => void log.push(word);
  const ask = (name: string, opts: Parameters<typeof openOverlay>[1] = {}): void => {
    openOverlay(
      (close) => {
        const bound = el('button', { id: `${name}-bound`, style: 'left: 210px; top: 100px' }, 'close as the finger lifts');
        bindTap(bound, { onTap: close });
        return el(
          'div',
          { class: 'panel', id: name },
          el('h2', {}, `About ${name}`),
          button(`${name}-yes`, 10, 100, say(`${name} yes`)),
          button(`${name}-close`, 110, 100, close),
          bound,
          el('input', { id: `${name}-field`, style: 'left: 10px; top: 200px' }),
        );
      },
      { ...opts, onClosed: say(`${name} closed`) },
    );
  };
  Object.assign(window, { ask, closeTopOverlay });
  onOverlayOpen(say('+'));
  onOverlayClose(say('-'));
  app.replaceChildren(
    button('open', 40, 310, () => ask('first')),
    button('open-first', 40, 40, () => ask('first', { readFirst: true })),
    button('under', 140, 310, say('under')),
    button('under2', 240, 310, say('under')),
    button('beside', 40, 600, say('beside')),
    el('input', { id: 'field', style: 'left: 140px; top: 600px' }),
    Object.assign(el('button', { id: 'tapped', style: 'left: 240px; top: 600px' }, 'tapped'), {}),
  );
  bindTap(document.querySelector<HTMLElement>('#tapped')!, { onTap: say('tapped'), onLong: say('hold') });
}
type Ask = { ask: (name: string, opts?: object) => void; closeTopOverlay: () => boolean };
const ask = (name: string, opts: object = {}): Promise<void> => page.run((name, opts) => (window as unknown as Ask).ask(name, opts), name, opts);
const panels = (): Promise<string> => page.run(() => [...document.querySelectorAll('.panel')].map((panel) => panel.id).join());
const focused = (): Promise<string> => page.run(() => document.activeElement?.id || document.activeElement?.tagName || '');

test('the tap that opens a panel presses nothing in it', async () => {
  await page.open(pageWithPanels);
  // The button "yes" of the panel comes up right under the finger.
  await page.twice('#open', { x: 70, y: 330 });
  await sleep(200);
  assert.deepEqual(await page.log(1), ['+'], 'a second tap of the same finger does nothing either');
  await sleep(A_WHILE);
  await page.tap('#first-yes');
  assert.deepEqual(await page.log(1), ['first yes']);
});

test('its other buttons answer at once', async () => {
  await page.open(pageWithPanels);
  await page.tap('#open');
  await page.tap('#first-close');
  assert.deepEqual(await page.log(3), ['+', 'first closed', '-']);

  // A finger that was down before the panel came presses nothing in it, however long it stays.
  await sleep(A_WHILE);
  await page.press('#under');
  await ask('second');
  await sleep(A_WHILE);
  await page.lift();
  await sleep(200);
  assert.deepEqual(await page.log(1), ['+']);
  assert.equal(await panels(), 'second');
});

test('a tap beside a panel closes it and presses nothing behind it', async () => {
  for (const where of ['#beside', '#field', '#tapped']) {
    for (const press of [page.tap, page.click]) {
      await page.open(pageWithPanels);
      const spot = await page.find(where);
      await ask('first');
      await sleep(A_WHILE);
      await press(spot);
      await sleep(200);
      assert.deepEqual(await page.log(3), ['+', 'first closed', '-'], where);
      assert.equal(await focused(), 'BODY', 'the field behind it does not take the keyboard');
      await press(spot);
      await sleep(100);
      assert.deepEqual(await page.log(), where === '#field' ? [] : [where.slice(1)], 'the next tap there is meant');
    }
  }
});

test('a second tap on the button that closed a panel presses nothing behind it', async () => {
  for (const [button, behind] of [['#first-close', '#under'], ['#first-bound', '#under2']]) {
    await page.open(pageWithPanels);
    await ask('first');
    await sleep(A_WHILE);
    await page.twice(button, behind);
    await sleep(200);
    assert.deepEqual(await page.log(3), ['+', 'first closed', '-'], button);
    await ask('first');
    await sleep(A_WHILE);
    assert.deepEqual(await page.flick(button, 0, 20, 20), ['+', 'first closed', '-'], `${button}, with a finger that slides`);
    await page.tap(behind);
    await sleep(200);
    assert.deepEqual(await page.log(), [], button);
    await sleep(A_WHILE);
    await page.tap(behind);
    assert.deepEqual(await page.log(1), ['under']);
  }
});

test('a panel that has to be read first', async () => {
  await page.open(pageWithPanels);
  await page.tap('#open-first');
  await page.tap('#beside');
  await page.key('Escape');
  await sleep(200);
  assert.deepEqual(await page.log(1), ['+'], 'a tap beside it and Escape do nothing for a moment');
  assert.equal(await focused(), 'first', 'and the keyboard stays with it');
  await page.tap('#first-yes');
  assert.deepEqual(await page.log(1), ['first yes'], 'its buttons answer');
  await sleep(READ);
  await page.tap({ x: 60, y: 620 });
  assert.deepEqual(await page.log(2), ['first closed', '-'], 'then a tap beside it closes it');

  await page.tap('#open-first');
  await sleep(READ);
  await page.key('Escape');
  assert.deepEqual(await page.log(3), ['+', 'first closed', '-'], 'and so does Escape');

  // Back is pressed on purpose.
  await page.tap('#open-first');
  assert.equal(await page.run(() => (window as unknown as Ask).closeTopOverlay()), true);
  assert.equal(await panels(), '');
  assert.equal(await page.run(() => (window as unknown as Ask).closeTopOverlay()), false, 'nothing left to close');
});

test('a panel that comes up in the middle of play', async () => {
  await page.open(pageWithPanels);
  await ask('first', { readFirst: 'all' });
  // The player was about to press something on the board.
  await page.tap('#first-yes');
  await page.tap('#first-bound');
  await page.tap('#beside');
  await sleep(200);
  assert.deepEqual(await page.log(1), ['+'], 'nothing answers for a moment, its buttons neither');
  assert.equal(await focused(), 'first');
  await sleep(READ);
  await page.tap('#first-yes');
  await sleep(500);
  await page.tap('#first-bound');
  assert.deepEqual(await page.log(3), ['first yes', 'first closed', '-'], 'and then all of them do');
});

test('a panel that asks for an answer is not closed by a tap beside it or by Escape', async () => {
  await page.open(pageWithPanels);
  await ask('first', { dismissable: false });
  await sleep(A_WHILE);
  await page.tap({ x: 60, y: 620 });
  await page.key('Escape');
  await sleep(100);
  assert.deepEqual(await page.log(1), ['+']);
  assert.equal(await focused(), 'first');
});

test('an open panel has the keyboard to itself', async () => {
  await page.open(pageWithPanels);
  await page.run(() => document.querySelector<HTMLElement>('#open')!.focus());
  await page.key('Enter');
  assert.equal(await focused(), 'first', 'the panel has it, and not a button of it');
  await page.key('Enter');
  const order: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.key('Tab');
    order.push(await focused());
  }
  assert.deepEqual(order, ['first-yes', 'first-close', 'first-bound', 'first-field', 'first-yes'], 'Tab goes round inside it');
  await page.key('Tab', true);
  assert.equal(await focused(), 'first-field', 'and Shift and Tab the other way');
  assert.deepEqual(await page.log(1), ['+']);

  // Another on top of it, which closes first.
  await page.run(() => document.querySelector<HTMLElement>('#first-yes')!.focus());
  await ask('second');
  await page.key('Tab');
  assert.equal(await focused(), 'second-yes');
  await page.key('Escape');
  assert.deepEqual(await page.log(3), ['+', 'second closed', '-'], 'one press closes one panel');
  assert.equal(await focused(), 'first-yes', 'and the keyboard is back where it was');
  await page.key('Escape');
  assert.equal(await focused(), 'open');
  assert.deepEqual(await page.log(2), ['first closed', '-']);

  // The one below goes first, for example because its puzzle is ready.
  await ask('first');
  await page.run(() => void kit.openOverlay(() => kit.el('div', { class: 'panel', id: 'top' }, kit.el('button', { id: 'ok' }, 'ok'))));
  await page.key('Tab');
  await page.run(() => document.querySelector<HTMLElement>('#first-close')!.click());
  assert.equal(await focused(), 'ok', 'the one on top keeps it');
});

test('a screen reader is told what has opened', async () => {
  await page.open(pageWithPanels);
  const told = (): Promise<string[]> =>
    page.run(() => {
      const panel = [...document.querySelectorAll('.panel')].at(-1)!;
      const name = document.getElementById(panel.getAttribute('aria-labelledby') ?? '')?.textContent ?? '';
      return [panel.getAttribute('role') ?? '', panel.getAttribute('aria-modal') ?? '', name];
    });
  await ask('first');
  assert.deepEqual(await told(), ['dialog', 'true', 'About first']);
  await page.run(() => kit.confirmDialog('Start again?', () => log.push('again'), 'Restart'));
  assert.deepEqual(await told(), ['dialog', 'true', 'Start again?'], 'a question is its own name');
});

test('a question does what it asks only with the right button', async () => {
  await page.open(pageWithPanels);
  const press = (label: string): Promise<void> =>
    page.run((label) => [...document.querySelectorAll('button')].find((button) => button.textContent === label)!.click(), label);
  await page.run(() => kit.confirmDialog('Start again?', () => log.push('again'), 'Restart'));
  await press('Cancel');
  assert.deepEqual(await page.log(2), ['+', '-']);
  await page.run(() => kit.confirmDialog('Start again?', () => log.push(`again, with ${kit.overlaysOpen()} open`), 'Restart'));
  await press('Restart');
  assert.deepEqual(await page.log(3), ['+', '-', 'again, with 0 open']);
});

test('a question can open the window for a file', async () => {
  // The panel has gone by then, and the game presses the field with the same finger hardly up.
  await page.open(pageWithPanels);
  await page.run(() => {
    const file = kit.el('input', { id: 'file', type: 'file', style: 'left: 40px; top: 700px' });
    file.addEventListener('change', () => (log.push(file.files![0].name), (file.value = '')));
    document.querySelector('#app')!.append(file);
  });
  await page.tab().willPick(fileURLToPath(import.meta.url));
  for (const press of ['tap', 'click'] as const) {
    await page.run(() => kit.confirmDialog('Replace what is there?', () => document.getElementById('file')!.click(), 'Choose file'));
    await sleep(A_WHILE);
    await page[press]('.overlay .primary');
    assert.deepEqual(await page.log(3), ['+', '-', 'panels.test.ts'], press === 'tap' ? 'with a finger' : 'with a mouse');
  }
});

test('short messages', async () => {
  await page.open(pageWithPanels);
  // A screen reader does not read out a region that arrives with its message in it.
  assert.equal(await page.run(() => document.querySelector('[role="status"]')?.textContent), '', 'there is a place for them from the start');
  const seen = (): Promise<string[]> => page.run(() => [...document.querySelectorAll('.toast')].map((node) => `${node.className}: ${node.textContent}`));
  await page.run(() => kit.toast('One', 300));
  await page.run(() => kit.toast('Two', 1500, 'bonus'));
  assert.deepEqual(await seen(), ['toast bonus: Two'], 'the new one takes the place of the last');
  assert.equal(await page.run(() => document.querySelector('.toast')!.closest('[role="status"]')?.getAttribute('aria-live')), 'polite');
  await sleep(700);
  assert.deepEqual(await seen(), ['toast bonus: Two'], 'and stays for its own time');
  await until('the message goes', 5000, async () => (await seen()).length === 0);
  await page.run(() => kit.toast('Three'));
  await page.run(() => kit.clearToast());
  assert.deepEqual(await seen(), []);
});
