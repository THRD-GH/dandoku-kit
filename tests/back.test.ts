import assert from 'node:assert/strict';
import test from 'node:test';
import { sleep, until } from './browser.ts';
import { smallPage } from './small-page.ts';

// These are in the page. See small-page.ts.
declare const kit: typeof import('../web/dom.ts') & typeof import('../web/panels.ts') & typeof import('../web/back.ts');
declare const log: string[];
declare const game: { page: number; to: (page: number) => void; ask: () => () => void; next: () => void };

const page = await smallPage();
test.after(() => page.stop());

/** A main page, a puzzle and its results, and panels that can be opened over all of them. */
function smallGame(): void {
  const { backWith, el, openOverlay, overlaysOpen } = kit;
  const app = document.querySelector('#app')!;
  const settle = backWith({ pages: () => game.page, leave: () => game.to(game.page - 1) });
  const button = (id: string, top: number, press: () => void) => {
    const node = el('button', { id, style: `left: 10px; top: ${top}px` }, id);
    node.addEventListener('click', press);
    return node;
  };
  Object.assign(window, {
    game: {
      page: 0,
      to(at: number) {
        game.page = at;
        app.replaceChildren(button('on', 10, () => game.to(at + 1)), button('home', 100, () => game.to(0)), button('ask', 550, () => void game.ask()));
        settle();
      },
      ask: () =>
        openOverlay((close) =>
          el('div', { class: 'panel' }, button('close', 10, close), button('more', 80, () => void game.ask()), button('main', 150, () => (close(), game.to(0))), button('again', 220, () => (close(), game.next()))),
        ),
      /** Another puzzle in the place of this one, once it has been made. */
      next() {
        const close = game.ask();
        setTimeout(() => (close(), game.to(1)), 100);
      },
    },
  });
  game.to(0);
  window.addEventListener('popstate', () => log.push(`${game.page}${'+'.repeat(overlaysOpen())}`));
}

/** The page the player is on, with a plus for every open panel. */
const where = (): Promise<string> => page.run(() => `${game.page}${'+'.repeat(kit.overlaysOpen())}`);
/** How many entries the browser has below the one it stands on, not counting the empty tab. */
const below = async (): Promise<number> => {
  const { currentIndex, entries } = await page.tab().raw('Page.getNavigationHistory');
  return entries.slice(0, currentIndex).filter(({ url }: { url: string }) => url !== 'about:blank').length;
};
const go = async (by: number): Promise<void> => {
  const { currentIndex, entries } = await page.tab().raw('Page.getNavigationHistory');
  await page.tab().raw('Page.navigateToHistoryEntry', { entryId: entries[currentIndex + by].id });
  await sleep(200);
};
const tap = async (...buttons: string[]): Promise<void> => {
  for (const button of buttons) {
    // Longer than a second tap in the same place would be ignored.
    await sleep(450);
    await page.tap(`${(await page.run(() => kit.overlaysOpen())) > 0 ? '.overlay:last-of-type ' : ''}#${button}`);
  }
  await sleep(250);
};
/** The history has to agree with the screen, or a Back too many leaves the game. A slow computer gets a moment for it. */
const stands = async (screen: string, message?: string): Promise<void> => {
  const want = `${screen}, ${Number(screen[0]) + screen.length - 1} entries below`;
  const seen = async (): Promise<string> => `${await where()}, ${await below()} entries below`;
  for (const end = Date.now() + 3000; Date.now() < end && (await seen()) !== want; ) await sleep(50);
  assert.equal(await seen(), want, message);
};

test('Back closes the panels one by one, then leaves the page', async () => {
  await page.open(smallGame);
  await stands('0');
  await tap('on', 'ask', 'more');
  await stands('1++');
  // The browser passes over an entry that is added without a touch. So nothing may be added here.
  for (const screen of ['1+', '1', '0']) {
    await go(-1);
    await stands(screen);
  }
  // And only then out of the game.
  assert.equal(await page.tab().read('history.state.depth'), 0);
});

test('what is closed in another way gives its entry back', async () => {
  await page.open(smallGame);
  await tap('ask', 'close');
  await stands('0', 'a panel closed by its button');
  await tap('on', 'ask', 'main');
  await stands('0', 'the main page, from a panel over the puzzle');
  await tap('on', 'on', 'home');
  await stands('0', 'the main page, from the results');
});

test('one panel in the place of another, and one puzzle after another, need no other entry', async () => {
  await page.open(smallGame);
  await tap('on', 'ask');
  await page.log();
  await tap('again');
  await stands('1');
  assert.deepEqual(await page.log(1), ['1'], 'the history moved once, when the panel of the new puzzle closed');
  await go(-1);
  await stands('0');
});

test('several steps back at once', async () => {
  await page.open(smallGame);
  await tap('on', 'on', 'ask');
  await stands('2+');
  await go(-3);
  await stands('0');
});

test('forward again changes nothing', async () => {
  await page.open(smallGame);
  await tap('on', 'ask');
  await go(-1);
  await go(1);
  await sleep(200);
  await stands('1');
  await go(-1);
  await stands('0');
});

test('what happens while the browser is still going back', async () => {
  await page.open(smallGame);
  await tap('ask', 'more');
  await page.run(async () => {
    kit.closeTopOverlay();
    // The browser has been asked to go back by then, and has not done it yet.
    for (let i = 0; i < 5; i++) await null;
    kit.closeTopOverlay();
  });
  await sleep(300);
  await stands('0', 'another panel closed');

  await tap('ask');
  await page.run(async () => {
    kit.closeTopOverlay();
    for (let i = 0; i < 5; i++) await null;
    game.ask();
    game.ask();
  });
  await sleep(300);
  await stands('0++', 'two others opened');
  await go(-1);
  await stands('0+');
});

test('a page loaded again in the middle of a puzzle starts from the first one', async () => {
  await page.open(smallGame);
  await tap('on', 'ask');
  await page.tab().raw('Page.reload');
  await sleep(300);
  await until('the page again', 5000, () => page.tab().read('Boolean(window.kit)'));
  await page.run(smallGame);
  await sleep(300);
  await stands('0');
  await tap('on');
  await stands('1');
});

test('a link to a place on the page is not Back', async () => {
  await page.open(smallGame);
  await tap('on', 'ask');
  await page.run(() => void (location.hash = 'here'));
  await sleep(200);
  assert.equal(await where(), '1+');
  await go(-1);
  assert.equal(await where(), '1');
  await go(-1);
  assert.equal(await where(), '0');
});

test('if the browser does not go back, the next Back still counts', async () => {
  await page.open(smallGame);
  await tap('on', 'ask');
  await page.run(() => {
    const real = history.go.bind(history);
    history.go = () => void (history.go = real);
    document.querySelector<HTMLElement>('.panel #close')!.click();
  });
  const depth = (want: number): Promise<boolean> => until(`${want} on the entry`, 5000, async () => (await page.tab().read('history.state.depth')) === want);
  await depth(1);
  await tap('ask');
  await depth(2);
  await go(-1);
  await until('the puzzle', 5000, async () => (await where()) === '1');
});
