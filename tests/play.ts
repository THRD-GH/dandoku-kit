/**
 * Plays one built game in a real browser, and tries what all four games promise
 * about a puzzle that is left, solved, or open twice.
 *
 *   node tests/play.ts <the game's dist folder> [case,case]
 *
 * From a game's own folder, after its build:
 *
 *   node ../dandoku-kit/tests/play.ts dist
 *
 * It finds out by itself which game it is, uses one browser and takes about two and a
 * half minutes. The cases:
 *
 *   untouched   both pages keep to the window, and a puzzle opened and left without an entry is not kept
 *   readable    no word on a button is cut off, on any page, and the board keeps its colours in Windows' contrast mode
 *   keys        Shift and a digit enters it, from the number pad as well
 *   closed      a page that is closed still puts its time down
 *   finished    the finished board can be looked at again until another puzzle is started
 *   twice       played in a second tab: the first takes it in and overwrites nothing
 *   solved      solved in a second tab: no other tab offers it, brings it back or loses the result
 *   full        no room in the browser's storage: the entries stay on the board
 *   blocked     a browser that stores nothing: the game can be played all the same, and says that it is not being saved
 *   update      the button in Settings says whether there is a new version, and brings it without losing the puzzle
 *   hurried     a second tap in the same place, after a page has come up or a panel was closed, does nothing
 *   back        Back closes the panel on top, then leaves the puzzle, and only from the main page the game
 *   opens       in the colours it had last. If it does not start it says so, and gives the player a copy of the games
 *
 * SIZE=1366x650 for another window. Below 1000 px wide it is a touch screen.
 * LETTERS=wide for letters as wide as GitHub's, where words need more room.
 * It needs Chrome; set BROWSER to the path of another one, such as Edge.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, until } from './browser.ts';
import { ANSWER, BUTTONS, CELLS, CUT_OFF, DONE, FINISHED, HOME, KEPT, MENU, ON_BOARD, OPEN, OUT, PANELS, PRINTED, RESUME, UNTIMED, browser, cards, folder, game, host, icon, nearlySolved, open, settles, width, type Copy } from './player.ts';

/** Longer than any run takes. After it the browser is closed, whatever it is doing. */
const LIMIT = 300_000;

// ----------------------------------------------------------------- the cases

let wrong = 0;
const say = (ok: boolean, line: string): void => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${game.slug.padEnd(8)} ${line}`);
  if (!ok) wrong += 1;
};

/** Settings, at the section with the rows about the game. */
const settings = async (a: Copy): Promise<void> => {
  await a.tap(icon('Settings'));
  await sleep(600);
  await a.tab.read(`(() => { ${BUTTONS}.find((b) => b.textContent.trim() === 'Game')?.click(); })()`);
  await sleep(300);
};
/** The button with these words, clear of the bar at the foot of a panel. */
const press = async (a: Copy, words: string): Promise<void> => {
  const it = `${BUTTONS}.find((b) => b.textContent.trim() === '${words}')`;
  await a.tab.read(`${it}?.scrollIntoView({ block: 'center' })`);
  await a.tap(it);
};

const cases: Record<string, () => Promise<void>> = {
  async untouched() {
    const a = await open(await browser.player());
    await a.go();
    const main = await a.wide();
    await a.start();
    const puzzle = await a.wide();
    // Letters are wider on some devices, and on GitHub: words have to give way, not the page.
    const out = [main.out, puzzle.out].filter(Boolean).join(', ');
    say(main.page <= width && puzzle.page <= width, `in a window ${width} px wide: main page ${main.page}, puzzle ${puzzle.page}${out && `, sticks out: ${out}`}`);
    await a.leave();
    await sleep(700);
    const kept = await a.kept();
    const offers = await a.offers();
    say(kept === null && offers === '', `opened and left without an entry: ${kept === null ? 'nothing' : 'a game'} stored, the main page offers "${offers}"`);
  },

  async readable() {
    const a = await open(await browser.player());
    const last = await nearlySolved(a);
    const cut: string[] = [];
    let looked = 0;
    const look = async (where: string): Promise<void> => {
      await sleep(400);
      looked += 1;
      for (const words of (await a.tab.read(CUT_OFF)) as string[]) cut.push(`"${words}" ${where}`);
    };
    await look('on the main page');
    for (const name of ['Settings', 'How to play', 'Stats']) {
      await a.tap(icon(name));
      await look(`in ${name}`);
      // Settings has two parts.
      const parts = `${BUTTONS}.filter((b) => b.closest('.section-tabs'))`;
      const count: number = await a.tab.read(`${parts}.length`);
      for (let i = 1; i < count; i++) {
        await a.tap(`${parts}[${i}]`);
        await look(`in ${name}, part ${i + 1}`);
      }
      if (await a.tab.read(`${PANELS}.length`)) await a.clear();
      else await a.tap(HOME);
      await sleep(500);
    }
    await a.resume();
    await look('in a puzzle');
    await a.tap(MENU);
    await look('in the menu of a puzzle');
    await a.clear();

    const colours = (): Promise<string> => a.tab.read(`[document.body, ...${CELLS}].map((it) => { const { backgroundColor, color, borderTopColor } = getComputedStyle(it); return backgroundColor + color + borderTopColor; }).join()`);
    const before = await colours();
    await a.tab.raw('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    await sleep(300);
    const kept = (await colours()) === before;
    await a.tab.raw('Emulation.setEmulatedMedia', { features: [] });

    await a.solve(last, true);
    await look('in the win box');
    say(cut.length === 0, `buttons on ${looked} pages and panels: ${cut.length === 0 ? 'every word can be read' : `CUT OFF: ${cut.join(', ')}`}`);
    say(kept, `in Windows' contrast mode the board ${kept ? 'looks as it does otherwise' : 'LOSES ITS COLOURS'}`);
  },

  async keys() {
    if (cards) return;
    const a = await open(await browser.player());
    await a.go();
    await a.start();
    // While Num Lock is on, Windows turns Shift and a digit on the number pad into an arrow, and says that Shift is up.
    const names = ['', 'End', 'ArrowDown', 'PageDown', 'ArrowLeft', 'Clear', 'ArrowRight', 'Home', 'ArrowUp', 'PageUp'];
    const pad = (digit: number): Promise<unknown> => a.tab.read(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: '${names[digit]}', code: 'Numpad${digit}', location: 3, modifierNumLock: true, bubbles: true, cancelable: true }))`);
    const empty: number[] = await a.tab.read(`${CELLS}.flatMap((c, i) => (i > 8 && !${PRINTED} && !${ANSWER} ? [i] : []))`);
    const enters = async (way: string, press: (digit: number) => Promise<unknown>): Promise<void> => {
      const cell = `${CELLS}[${empty.shift()}]`;
      await a.tap(cell);
      await sleep(150);
      // Three small marks first. A press that only counts as one more of them then gives no answer, or another one.
      for (const digit of [5, 1, 9]) await a.key(`${digit}`, `Digit${digit}`, 48 + digit);
      let entered = false;
      for (const digit of [5, 1, 9]) {
        if (entered) break;
        await press(digit);
        await sleep(200);
        entered = (await a.tab.read(`((c) => ${ANSWER})(${cell})`)) === `${digit}`;
      }
      say(entered, `Shift and a digit ${way}: ${entered ? 'entered as the answer' : 'NOT ENTERED'}`);
    };
    await enters('above the letters', a.answer);
    await enters('on the number pad', pad);
  },

  async closed() {
    const device = await browser.player();
    const a = await open(device);
    await a.go();
    await a.start();
    await a.enter();
    const b = await open(device);
    const time = (): Promise<number> => b.tab.read(`${KEPT}[0].elapsedMs`);
    await a.comeBack();
    const before = await time();
    await sleep(4000);
    await a.tab.go('about:blank');
    const more = async (): Promise<number> => ((await time()) - before) / 1000;
    // What a page stores on its way out can reach the other one seconds later.
    await until('', 8000, async () => (await more()) > 2.5).catch(() => {});
    const seconds = await more();
    // The clock may tick once a second, so the last one can be missing.
    say(seconds > 2.5 && seconds < 8, `closed 4 s after the last entry: ${seconds.toFixed(1)} s more on the stored clock`);
  },

  async finished() {
    const a = await open(await browser.player());
    const last = await nearlySolved(a);
    await a.resume();
    await a.solve(last);
    const was = await a.look();
    const compare = async (when: string): Promise<void> => {
      await sleep(500);
      const now = await a.look();
      const differs = [now.board !== was.board && 'another board', now.clock !== was.clock && `the clock at ${now.clock} instead of ${was.clock}`, now.stored !== was.stored && 'something was stored'].filter(Boolean);
      say(differs.length === 0, `${when}: ${differs.join(', ') || `the board as it was, ${was.clock}`}`);
    };
    await a.leave();
    if (!(await a.offersFinished())) return say(false, 'solved and left: the main page does not offer the finished board');
    await a.tap(FINISHED);
    await compare('solved, left, and "Finished" pressed on the main page');
    // Neither a press nor a key may do anything to it now.
    await a.tap(`${CELLS}.find((c, i) => i > 20 && !${PRINTED})`);
    await a.answer(3);
    await a.key('Delete', 'Delete', 46);
    await sleep(900);
    await compare('a cell pressed, a digit and Delete');
    if (!cards) {
      await a.tab.read(`${MENU}?.click()`);
      await sleep(500);
      await a.tab.read(`${BUTTONS}.find((b) => /^stats/i.test(b.textContent.trim()))?.click()`);
      await sleep(700);
      const gone = !(await a.tab.read(ON_BOARD));
      await a.tab.read('history.back()');
      await sleep(500);
      if (gone) await compare('Stats and back');
      else say(false, 'Stats did not open from the finished board');
    }
    await a.leave();
    const still = await a.offersFinished();
    await a.start();
    await a.enter();
    await a.leave();
    say(still && !(await a.offersFinished()), `offered again after a look: ${still}; still offered once another puzzle was started: ${await a.offersFinished()}`);
  },

  async twice() {
    const device = await browser.player();
    const a = await open(device);
    await a.go();
    await a.start();
    await a.enter();
    const b = await open(device);
    await b.go();
    await b.resume();
    await b.enter();
    await b.enter();
    await a.comeBack();
    const shown = await settles(a.entries, 3);
    // Out of sight again: a phone stops the page here, so whatever it writes, it writes now.
    await b.tab.show();
    await sleep(1000);
    const left = await b.kept();
    await a.comeBack();
    await a.enter();
    const more = await a.entries();
    await a.leave();
    const end = await settles(a.kept, 4);
    say(shown === 3 && left === 3 && more === 4 && end === 4, `one entry, two more in a second tab, one more here: ${shown}, ${left}, ${more} and ${end} (should be 3, 3, 4 and 4)`);
  },

  async solved() {
    const device = await browser.player();
    const a = await open(device);
    const last = await nearlySolved(a);
    await a.resume();
    const menu = await open(device);
    await menu.go();
    const before = await menu.offers();
    const b = await open(device);
    await b.go();
    await b.resume();
    await b.solve(last);
    await menu.comeBack();
    const after = await settles(menu.offers, '');
    say(before !== '' && after === '', `a main page left open offered "${before}"; solved in another tab it offers "${after}"`);
    await a.comeBack();
    await a.leave();
    await sleep(700);
    const back = await a.kept();
    await a.start();
    await a.enter();
    await a.leave();
    say(back === null && (await a.results()) === 1, `the tab that still had it open: ${back === null ? 'not stored again' : 'STORED AGAIN'}; results kept after another puzzle: ${await a.results()} (should be 1)`);
  },

  async full() {
    const device = await browser.player();
    const a = await open(device);
    await a.go();
    await a.start();
    await a.enter();
    await a.tab.read(`(() => { const write = Storage.prototype.setItem; window.noRoom = true; Storage.prototype.setItem = function (...all) { if (window.noRoom) throw new DOMException('no room', 'QuotaExceededError'); return write.apply(this, all); }; return 1; })()`);
    await a.enter();
    await a.enter();
    const b = await open(device);
    await b.go();
    await a.comeBack();
    await sleep(500);
    const shown = await a.entries();
    await a.tab.read('window.noRoom = false');
    await a.enter();
    await a.leave();
    const end = await settles(a.kept, 4);
    say(shown === 3 && end === 4, `one entry stored, then two without room: ${shown} on the board when shown again; with room again and one more, ${end} stored (should be 3 and 4)`);
  },

  async blocked() {
    const a = await open(await browser.player());
    // This is how Edge, Chrome and Firefox refuse. The message goes away by itself, so take it down when it comes.
    await a.tab.raw('Page.addScriptToEvaluateOnNewDocument', { source: `
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); } });
      window.told = '';
      new MutationObserver(() => { window.told ||= [...document.querySelectorAll('.toast')].map((it) => it.textContent).find((words) => /not being saved/.test(words)) ?? ''; }).observe(document, { childList: true, subtree: true, characterData: true });` });
    await a.go();
    await a.start();
    await a.enter();
    await a.leave();
    const offers = await a.offers();
    if (offers) await a.resume();
    const entries = await a.entries();
    const told = await a.tab.read('window.told');
    const { errors } = a.tab;
    say(entries === 1 && told !== '' && errors.length === 0, `one entry in a browser that stores nothing: the main page offers "${offers}", ${entries} on the board after that; ${told ? `the player is told "${told}"` : 'NOTHING IS SAID'}${errors.length > 0 ? `; ERRORS: ${errors.join(' | ')}` : ''}`);
  },

  async update() {
    const a = await open(await browser.player());
    await a.go();
    await a.start();
    await a.enter();
    await a.leave();
    await settings(a);
    const ask = async (): Promise<string> => {
      await a.tab.read(`document.querySelector('.toast')?.remove()`);
      await press(a, 'Check for updates');
      return until('', 15_000, () => a.tab.read(`document.querySelector('.toast')?.textContent`)).catch(() => 'NOTHING IS SAID');
    };
    const latest = await ask();
    host.become('off');
    const offline = await ask();
    host.become('up');
    say(/latest version/.test(latest) && /no answer/i.test(offline), `asked for a new version: "${latest}" And without a connection: "${offline}"`);

    // Another version on the site: its page names a file this one does not have, and its worker has another number.
    const files = ['index.html', 'sw.js'].map((name) => join(folder, game.slug, name));
    const [page, worker] = files.map((file) => readFileSync(file, 'utf8'));
    try {
      writeFileSync(files[0], page.replace('</head>', '<meta name="newer" content="assets/newer.js"></head>'));
      writeFileSync(files[1], worker.replace(/const VERSION = '\w+'/, `const VERSION = 'newer'`));
      const news = await ask();
      const restarted = await until('', 20_000, () => a.tab.read(`Boolean(document.querySelector('meta[name="newer"]') && ${game.start})`)).catch(() => false);
      const kept = await a.kept();
      say(/new version/.test(news) && restarted && kept === 1, `with a new version on the site: "${news}" ${restarted ? 'It does' : 'IT DOES NOT'}, with ${kept} entry of the puzzle that was left (should be 1)`);
    } finally {
      writeFileSync(files[0], page);
      writeFileSync(files[1], worker);
    }
  },

  async hurried() {
    const a = await open(await browser.player());
    const last = await nearlySolved(a);
    const theme = (): Promise<string> => a.tab.read(`document.documentElement.dataset.theme ?? ''`);
    /** Out by the button in the puzzle, or by the menu in the game that has none. The last tap of the way is made by `how`. */
    const out = async (how: (element: string) => Promise<unknown>): Promise<void> => {
      if (!(await a.tab.read(`Boolean(${HOME})`))) await a.tap(icon('Menu'));
      else {
        await how(HOME);
        await sleep(600);
        // One game asks first.
        if (!(await a.tab.read(`${ON_BOARD} && Boolean(${OUT})`))) return;
      }
      await sleep(600);
      await how(OUT);
    };
    const twice = async (way: string, go: () => Promise<unknown>): Promise<void> => {
      const was = await theme();
      await go();
      await sleep(900);
      const open = await a.tab.read(OPEN);
      const toggled = (await theme()) !== was;
      say(open === '' && !toggled, `${way}, tapped twice: ${open || (toggled ? 'day and night changed' : 'the main page')}`);
      if (open !== '' || toggled) await a.go();
    };

    /** A stray digit may have solved the puzzle, so begin again. */
    const again = async (): Promise<void> => {
      await a.settle(true);
      Object.assign(last, await nearlySolved(a));
    };
    /** A panel on the page that is up now, closed by its own button. */
    const shut = async (name: string, page: string): Promise<void> => {
      await until(`the panel with ${name}`, 3000, () => a.tab.read(`Boolean(${DONE})`));
      await sleep(600);
      const game = await a.tab.read(UNTIMED);
      const before = await a.look();
      await a.tapTwice(DONE);
      await sleep(900);
      const open = await a.tab.read(OPEN);
      const played = (open === page && (await a.look()).board !== before.board) || (await a.tab.read(UNTIMED)) !== game;
      say(open === page && !played, `${name}, closed with two taps: ${played ? 'SOMETHING WAS PLAYED' : open || 'the main page'}`);
      if (played) await again();
      else if (open !== page) await a.go();
    };

    const stored = await a.tab.read(UNTIMED);
    await a.tapTwice(RESUME);
    await until('the puzzle that was left', 9000, () => a.tab.read(ON_BOARD));
    await sleep(1200);
    const into = await a.tab.read(OPEN);
    const touched = (await a.tab.read(UNTIMED)) !== stored;
    say(into === 'a puzzle' && !touched && (await a.tab.read(`!${PANELS}.length`)), `Resume, tapped twice: ${touched ? 'SOMETHING WAS PLAYED' : into}`);
    if (touched) {
      await again();
      await a.resume();
    }
    await a.clear();
    await a.tab.read(`${MENU}?.click()`);
    await sleep(500);
    if (await a.tab.read(`(() => { const it = ${BUTTONS}.find((b) => /^settings/i.test(b.textContent.trim())); it?.click(); return Boolean(it); })()`)) await shut('Settings in a puzzle', 'a puzzle');
    if (!(await a.tab.read(ON_BOARD))) await a.resume();
    await a.clear();
    await twice('the way out of a puzzle', () => out(a.tapTwice));
    for (const name of ['Settings', 'How to play']) {
      await a.tap(icon(name));
      await shut(`${name} on the main page`, '');
    }
    await a.resume();
    await a.solve(last, true);
    await twice('the way out in the win box', () => a.tapTwice(OUT));
    if (await a.offersFinished()) {
      await a.tap(FINISHED);
      await sleep(600);
      await twice('the way out of the finished board', () => out(a.tapTwice));
    } else say(false, 'the finished board is gone after that');
    await a.tapTwice(icon('Stats'));
    await sleep(900);
    // In one game it is a panel over the main page.
    if (await a.tab.read(`!${PANELS}.length`)) await twice('the way out of Stats', () => a.tapTwice(HOME));
    else await a.clear();

    // What it must not cost: any other press, however quick.
    await a.tap(icon('Settings'));
    await sleep(700);
    const beside = await a.tab.read(`(() => { const r = ${icon('Settings')}.getBoundingClientRect(); const at = { x: r.x + r.width / 2, y: r.y + r.height / 2 }; return document.elementFromPoint(at.x, at.y)?.matches('.overlay, .shade') ? at : null; })()`);
    if (beside) {
      await a.press(beside);
      await sleep(100);
      await a.press(beside);
      await sleep(700);
      const reopened = await a.tab.read(OPEN);
      say(reopened !== '', `beside Settings, where its button is, tapped twice: closed and ${reopened ? 'opened again' : 'THE SECOND TAP WAS LOST'}`);
    }
    await a.clear();
    await a.tap(icon('Settings'));
    await sleep(500);
    const answers = await a.tab.read(OPEN);
    await a.clear();
    await a.start();
    let at = { x: 0, y: 0 };
    await out(async (element) => {
      at = await a.spot(element);
      await a.tap(element);
    });
    const far = `[${icon('Settings')}, ${game.start}].find((b) => { const r = b?.getBoundingClientRect(); return r && Math.hypot(r.x + Math.min(r.width / 2, 30) - ${at.x}, r.y + r.height / 2 - ${at.y}) > 80; })`;
    await a.tap(far);
    await sleep(700);
    const quick = await a.tab.read(OPEN);
    say(answers !== '' && quick !== '', `Settings a moment later: ${answers || 'NO ANSWER'}; another button straight after the way out: ${quick || 'NO ANSWER'}`);
  },

  async back() {
    const a = await open(await browser.player());
    const last = await nearlySolved(a);
    const history = (): Promise<{ currentIndex: number; entries: { id: number }[] }> => a.tab.raw('Page.getNavigationHistory');
    let main = (await history()).currentIndex;
    const anew = async (): Promise<void> => {
      await a.go();
      main = (await history()).currentIndex;
    };
    /**
     * What the player sees with one Back after another. The browser passes over an entry
     * that was added without a touch, so if the game adds one after a Back, the next one
     * leaves the game. That does not happen here, so look at the entries.
     */
    const back = async (name: string, ...want: string[]): Promise<void> => {
      const seen: string[] = [];
      let at = 0;
      for (let i = 0; i < want.length; i++) {
        const { currentIndex, entries } = await history();
        await a.tab.raw('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id });
        await sleep(800);
        ({ currentIndex: at } = await history());
        const screen = await a.tab.read(`(${PANELS}.length ? 'a panel over ' : '') + (${ON_BOARD} ? 'a puzzle' : 'the main page')`);
        seen.push(`${screen}${at === currentIndex - 1 ? '' : ' WITH A NEW ENTRY'}`);
      }
      say(seen.join() === want.join() && at === main, `Back, with ${name}: ${seen.join(', then ')}${at === main ? '' : `, ${at - main} ENTRIES LEFT OVER`}`);
      if (at !== main) await anew();
    };

    await a.resume();
    await a.tap(MENU);
    await sleep(600);
    await back('a panel over a puzzle', 'a puzzle', 'the main page');
    await a.tap(icon('Settings'));
    await sleep(600);
    await back('Settings over the main page', 'the main page');

    // Closed and left with the game's own buttons, there is nothing for Back to undo.
    await a.resume();
    await a.tap(MENU);
    await sleep(600);
    await a.clear();
    await a.tap((await a.tab.read(`Boolean(${HOME})`)) ? HOME : MENU);
    await sleep(600);
    if (await a.tab.read(ON_BOARD)) await a.tap(OUT);
    await sleep(900);
    const { currentIndex: at } = await history();
    say(at === main, `a puzzle and its menu, left with their own buttons: ${at - main} entries left over`);
    if (at !== main) await anew();

    await a.resume();
    await a.solve(last, true);
    await back('the win box open', 'a puzzle', 'the main page');
  },

  async opens() {
    const a = await open(await browser.player());
    await a.go();
    await a.start();
    await a.enter();
    await a.leave();
    await a.tap(icon('Switch to night'));
    await sleep(600);
    const colours = (): Promise<string> => a.tab.read(`[document.documentElement.dataset.theme, document.querySelector('meta[name="theme-color"]').content, getComputedStyle(document.body).backgroundColor].join(', ')`);
    const night = await colours();

    // From here on, every file comes from the host and not from the device.
    await a.tab.raw('Network.setBypassServiceWorker', { bypass: true });
    await a.tab.raw('Network.setCacheDisabled', { cacheDisabled: true });
    const page = readFileSync(join(folder, game.slug, 'index.html'), 'utf8');
    const program = join(folder, game.slug, /<script type="module"[^>]* src="\.\/([^"]+)"/.exec(page)?.[1] ?? '');
    const whole = readFileSync(program);
    const button = (words: string): string => `[...document.querySelectorAll('.rescue button')].find((b) => b.textContent.startsWith('${words}'))`;
    const rescued = async (): Promise<string> => {
      await a.tab.go('about:blank');
      await a.tab.go(`${host.url}${game.slug}/`);
      return until('', 4000, () => a.tab.read(`document.querySelector('.rescue')?.innerText`)).catch(() => '');
    };
    try {
      rmSync(program);
      const lost = await rescued();
      const early = await colours();
      say(early === night, `before the game is there, the page has ${early === night ? 'its' : `${early} instead of ${night} for`} colours`);
      const choices = await a.tab.read(`document.querySelectorAll('.rescue button').length`);
      say(/files did not arrive/.test(lost) && choices === 1, `its program does not arrive: ${lost ? `"${lost.split('\n')[0]}", ${choices} button` : 'NOTHING IS SAID'}`);

      writeFileSync(program, `throw new Error('broken on purpose');`);
      const broken = await rescued();
      say(/broken on purpose/.test(broken), `its program breaks down: ${broken ? `"${broken.split('\n')[0]}", with the reason` : 'NOTHING IS SAID'}`);
      await a.tab.read(`(() => { const make = URL.createObjectURL; URL.createObjectURL = (blob) => { window.copied = blob.text(); return make.call(URL, blob); }; window.confirm = () => true; })()`);
      await a.tap(button('Save a copy'));
      const copy: string = await a.tab.read('window.copied');
      await a.tap(button('Clear unfinished'));
      await sleep(1000);
      const left = await a.kept();
      writeFileSync(program, whole);
      await a.tap(button('Try again'));
      await until('the main page after all', 9000, () => a.tab.read(`Boolean(${game.start}) && !document.querySelector('.rescue')`));
      await a.clear();
      say(left === null && (await a.offers()) === '' && (await colours()) === night, `without the unfinished game it starts again: ${(await a.offers()) || 'no game offered'}, settings ${(await colours()) === night ? 'kept' : 'LOST'}`);

      // The copy, back in by the game's own Import and through the browser's own window for a file.
      const file = join(folder, 'backup.json');
      writeFileSync(file, copy);
      await a.tab.willPick(file);
      await settings(a);
      for (const words of ['Import data', 'Choose file']) {
        await press(a, words);
        await sleep(700);
      }
      const back = await settles(a.kept, 1);
      say(back === 1, `the copy, taken back with Import: ${back === 1 ? 'the game is there again' : 'THE GAME IS NOT THERE'}`);
    } finally {
      writeFileSync(program, whole);
    }
  },
};

const asked = process.argv[3]?.split(',') ?? Object.keys(cases);
const unknown = asked.filter((name) => !cases[name]);
const finish = async (): Promise<void> => {
  await browser.stop();
  host.stop();
  rmSync(folder, { recursive: true, force: true });
};
const late = setTimeout(async () => {
  console.log(`  FAIL ${game.slug.padEnd(8)} stopped after ${LIMIT / 1000} s`);
  await finish();
  process.exit(1);
}, LIMIT);
try {
  if (unknown.length > 0) throw new Error(`No such case: ${unknown.join(', ')}. There are ${Object.keys(cases).join(', ')}`);
  for (const name of asked) {
    try {
      await cases[name]();
    } catch (error) {
      say(false, `${name} did not get to its end: ${(error as Error).message}`);
    }
  }
} finally {
  clearTimeout(late);
  await finish();
}
console.log(wrong === 0 ? 'all fine' : `${wrong} wrong`);
process.exitCode = wrong === 0 ? 0 : 1;
