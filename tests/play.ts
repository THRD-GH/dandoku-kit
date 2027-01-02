/**
 * Plays one built game in a real browser, and tries what all the games promise
 * about a puzzle that is left, solved, or open twice.
 *
 *   node tests/play.ts <the game's dist folder> [case,case]
 *
 * From a game's own folder, after its build:
 *
 *   node ../dandoku-kit/tests/play.ts dist
 *
 * It finds out by itself which game it is, uses one browser and takes about three
 * minutes. The cases:
 *
 *   untouched   both pages keep to the window, and a puzzle opened and left without an entry is not kept
 *   readable    no word on a button is cut off, on any page, and the board keeps its colours in Windows' contrast mode
 *   keys        Shift and a digit enters it, from the number pad as well
 *   closed      a page that is closed still puts its time down, and when the game is opened again, undo goes back to the start
 *   finished    the win box stands beside the board if the keys do, and the finished board can be looked at again until another puzzle is started
 *   twice       played in a second tab: the first takes it in and overwrites nothing
 *   solved      solved in a second tab: no other tab offers it, brings it back or loses the result
 *   full        no room in the browser's storage: the entries stay on the board
 *   blocked     a browser that stores nothing: the game can be played all the same, and says that it is not being saved
 *   update      the button in Settings says whether there is a new version, and brings it without losing the puzzle
 *   hurried     a second tap in the same place, after a page has come up or a panel was closed, does nothing
 *   typed       fast play loses nothing: a finger may slide as it lifts, and the next one come down before that
 *   slides      it may slide on every other button in a puzzle too, and on the one that closes what that has opened
 *   holds       a key that is set to want a hold asks for it, lights up under the finger, and a switch counts at once
 *   back        Back closes the panel on top, then leaves the puzzle, and only from the main page the game. At its foot is the way to the other games
 *   opens       in the colours it had last, scrollbars too. If it does not start it says so, and gives the player a copy of the games
 *
 * SIZE=1366x650 for another window. Below 1000 px wide it is a touch screen.
 * LETTERS=wide for letters as wide as GitHub's, where words need more room.
 * It needs Chrome; set BROWSER to the path of another one, such as Edge.
 */
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { sleep, until } from './browser.ts';
import { ANSWER, BUTTONS, CELLS, CUT_OFF, DONE, FINISHED, FITS, HAND, HARMLESS, HOME, KEPT, MENU, ON_BOARD, OPEN, OUT, PANELS, PRINTED, RESUME, UNTIMED, WIN_BOX, browser, cards, folder, game, host, icon, nearlySolved, open, settles, touch, width, type Copy } from './player.ts';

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
type Spot = Awaited<ReturnType<Copy['spot']>>;
/** One finger, that far away by the time it lifts. For how many milliseconds it was down, at most. */
const flick = async (a: Copy, { x, y }: Spot, [dx, dy]: number[], before?: () => Promise<void>): Promise<number> => {
  const landed = Date.now();
  for (const part of [0, 0.3, 0.6, 1]) await a.finger(0, { x: x + part * dx, y: y + part * dy });
  await before?.();
  await a.finger(0, null);
  const down = Date.now() - landed;
  await sleep(150);
  return down;
};
/** Little more than a millimetre is enough for the browser to take it for a scroll. This is three. */
const SLIDES = [[0, 20], [0, -20], [20, 0], [-20, 0]];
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

    await a.go();
    await a.resume();
    const entries = [await a.entries()];
    const undo = `${BUTTONS}.find((it) => /^undo/i.test(it.getAttribute('aria-label') ?? it.textContent.trim()) && !it.disabled)`;
    for (let i = 0; i < 2 && (await a.tab.read(`Boolean(${undo})`)); i++) {
      await a.tap(undo);
      // Longer than two quick taps.
      await sleep(600);
      entries.push(await a.entries());
    }
    say(entries.join() === '2,1,0', `opened again, and Undo pressed twice: ${entries.join(', ')} entries on the board (should be 2, 1, 0)`);
  },

  async finished() {
    const a = await open(await browser.player());
    const last = await nearlySolved(a);
    await a.resume();
    await a.solve(last, true);
    // Under the board there is no room for the box, so there it may cover some of it.
    const { beside, covers, off } = await a.tab.read(`(() => {
      const at = (it) => it?.getBoundingClientRect();
      const [board, keys, dojo] = ['.play .board', '.play ${cards ? '.hand-row' : '.key'}', '.fireworks-dojo'].map((it) => at(document.querySelector(it)));
      const box = at(${WIN_BOX});
      const apart = (one, other) => one.right <= other.left + 1 || other.right <= one.left + 1;
      const under = box.top >= board.bottom - 1 || box.bottom <= board.top + 1;
      return { beside: apart(board, keys), covers: !apart(board, box) && !under, off: dojo ? Math.round(Math.abs(dojo.left + dojo.right - box.left - box.right) / 2) : null };
    })()`);
    const amiss = [beside && covers && 'COVERS THE BOARD although the keys stand beside it', off > 2 && `its dojo HANGS IN THE AIR, ${off} px from the middle`].filter(Boolean);
    say(amiss.length === 0, `the win box: ${amiss.join(', ') || `${covers ? 'at the foot of the window, over some of the board' : 'the whole board is in sight'}, ${off === null ? 'no dojo' : 'the dojo on top of it'}`}`);
    await a.key('Escape', 'Escape', 27);
    await until('the win box closes', 3000, () => a.tab.read(`!${WIN_BOX}`));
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
    await a.tap(`${CELLS}.find((c, i, all) => i > Math.min(20, all.length / 2) && !${PRINTED})`);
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

  async typed() {
    // A mouse does not slide, and has no second thumb.
    if (!touch) return;
    const a = await open(await browser.player());
    await a.go();
    await a.start();
    /** Two thumbs, the second down before the first has lifted. */
    const both = async (first: Spot, second: Spot): Promise<void> => {
      await a.finger(1, first);
      await a.finger(2, second);
      await a.finger(1, null);
      await a.finger(2, null);
      await sleep(150);
    };
    const count = async (what: string, want: number, got: number): Promise<void> => say(got === want, `${what}: ${got} of ${want} counted`);

    if (!cards) {
      // Eight empty cells, every fourth from the top if there are enough, and so out of the way of what may lie over the foot of the board.
      const free: number[] = await a.tab.read(`${CELLS}.flatMap((c, i) => (${PRINTED} || ${ANSWER} ? [] : [i])).filter((_, i, all) => i % Math.min(4, Math.floor(all.length / 8)) === 0).slice(0, 8)`);
      /** A small board has fewer digits than nine. Then they begin again at 1. */
      const digits: number = await a.tab.read(`[...document.querySelectorAll('.play .key')].filter((k) => k.offsetParent && /^[1-9]/.test(k.textContent.trim())).length`);
      const digit = (n: number): number => ((n - 1) % digits) + 1;
      const cell = (i: number): Promise<Spot> => a.spot(`${CELLS}[${free[i]}]`);
      const key = (digit: number): Promise<Spot> => a.spot(`[...document.querySelectorAll('.play .key')].find((k) => k.offsetParent && k.textContent.trim().startsWith('${digit}'))`);
      const shown = (i: number): Promise<string> => a.tab.read(`(() => { const c = ${CELLS}[${free[i]}]; return ${ANSWER}; })()`);
      let slid = 0;
      for (const [i, way] of SLIDES.entries()) {
        await a.press(await cell(i));
        await flick(a, await key(i + 1), way);
        if ((await shown(i)) === String(i + 1)) slid += 1;
      }
      await count('digits typed with a finger that slides 20 px as it lifts', 4, slid);
      await a.press(await cell(4));
      const three = [5, 6, 7].map(digit);
      for (const [i, it] of three.entries()) await both(await key(it), await cell(i + 5));
      const typed = [await shown(4), await shown(5), await shown(6), await shown(7)];
      say(typed.join() === `${three},`, `${three.join(', ')} typed with one thumb while the other picks the next cell: the cells have ${typed.map((it) => it || 'nothing').join(', ')}`);
      await flick(a, await key(4), [150, 60]);
      const swiped = (await shown(7)) !== typed[3];
      say(!swiped, `a swipe across the keys: ${swiped ? 'A DIGIT WAS TYPED' : 'nothing'}`);
      return;
    }

    if (!(await a.tab.read(`${HAND}.length`))) await a.tap(`document.querySelector('.play .deckpile')`);
    await sleep(700);
    const card = (i: number): Promise<Spot> => a.spot(`${HAND}[${i}]`);
    const picked = (): Promise<number> => a.tab.read(`${HAND}.findIndex((c) => c.matches('.sel, .selected'))`);
    let slid = 0;
    for (const [i, way] of SLIDES.entries()) {
      await flick(a, await card(i), way);
      if ((await picked()) === i) slid += 1;
    }
    await count('cards picked with a finger that slides 20 px as it lifts', 4, slid);
    /** A card in the hand and a cell it fits, with no card picked. */
    const pair = async (): Promise<{ at: number; cell: Spot }> => {
      for (let at = 0; at < (await a.tab.read(`${HAND}.length`)); at++) {
        if ((await picked()) !== at) await a.tap(`${HAND}[${at}]`);
        await sleep(450);
        if (!(await a.tab.read(`Boolean(${FITS})`))) continue;
        const cell = await a.spot(FITS);
        await a.tap(`${HAND}[${at}]`);
        await sleep(450);
        return { at, cell };
      }
      throw new Error('no card in the hand fits anywhere');
    };
    const before = await a.entries();
    const one = await pair();
    await both(await card(one.at), one.cell);
    await sleep(400);
    await a.clear();
    const two = await pair();
    await a.press(await card(two.at));
    await sleep(450);
    const next = (two.at + 1) % (await a.tab.read(`${HAND}.length`));
    const name = `(c) => c.textContent.trim() + c.className.replace(/ ?sel(ected)?/, '')`;
    const want = await a.tab.read(`(${name})(${HAND}[${next}])`);
    await both(two.cell, await card(next));
    await sleep(400);
    const got = await a.tab.read(`(() => { const c = ${HAND}.find((c) => c.matches('.sel, .selected')); return c ? (${name})(c) : 'no card'; })()`);
    await count('cards put down with two thumbs', 2, (await a.entries()) - before);
    say(got === want, `the next card, picked before the finger on the board has lifted: ${got === want ? 'that card' : `${got} instead of ${want}`}`);
  },

  async slides() {
    // A mouse does not slide.
    if (!touch) return;
    const a = await open(await browser.player());
    /** A puzzle in which every change is counted, but not what changes by itself, such as the clock. */
    const fresh = async (): Promise<void> => {
      await a.go();
      await a.start();
      await a.tab.read(`(() => {
        const alone = new Map();
        window.waiting = true;
        // The light under a finger goes out whether its press has counted or not.
        const unlit = (names) => (names ?? '').split(' ').filter((name) => name && name !== 'holding').join(' ');
        new MutationObserver((all) => {
          for (const { target, type, attributeName, oldValue } of all) {
            if (attributeName === 'class' && unlit(oldValue) === unlit(target.getAttribute('class'))) continue;
            const known = alone.get(target) ?? new Set();
            alone.set(target, known);
            if (window.waiting) known.add(type + attributeName);
            else if (!known.has(type + attributeName)) window.changes += 1;
          }
        }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true });
      })()`);
      await sleep(1200);
      await a.tab.read('void (window.waiting = false)');
    };
    /** Nothing over the board, so that the next button can be pressed. */
    const ready = async (): Promise<void> => {
      await a.clear();
      if (!(await a.tab.read(`${ON_BOARD} && !document.querySelector('.paused')`))) await fresh();
    };
    /** What changes as a finger lifts, this far from where it came down. On a busy computer that may take so long that it was a hold, and then it is done again. */
    const strike = async (at: Spot, way: number[]): Promise<number> => {
      for (let tries = 1; ; tries++) {
        const down = await flick(a, at, way, () => a.tab.read('void (window.changes = 0)'));
        await sleep(150);
        if (down < 400 || tries === 4) return a.tab.read('window.changes');
        await ready();
      }
    };
    const single = `[...document.querySelectorAll('.play button')].filter((b) => b.offsetParent && !b.disabled && !b.closest('.board, .numpad, .keypad, .hand-row, .free-row'))`;
    const named = `((b) => (b.getAttribute('aria-label') || b.textContent).trim())`;
    const closes = `${JSON.stringify(HARMLESS)}.map((name) => ${BUTTONS}.find((b) => b.textContent.trim() === name || b.getAttribute('aria-label') === name)).find(Boolean)`;
    await fresh();
    // A page that is higher than a low window has to be pulled, so there up and down is a scroll.
    const ways = SLIDES.slice((await a.tab.read(`document.documentElement.scrollHeight > innerHeight + 1`)) ? 2 : 0);
    const names: string[] = await a.tab.read(`${single}.map(${named})`);
    const lost: string[] = [];
    const opened: string[] = [];
    const stuck: string[] = [];
    for (const [i, name] of names.entries()) {
      const way = ways[i % ways.length];
      const at = await a.spot(`${single}.find((b) => ${named}(b) === ${JSON.stringify(name)})`);
      // If a still finger changes nothing either, there was nothing to do, such as to rub out.
      if ((await strike(at, way)) === 0 && (await strike(at, [0, 0])) > 0) lost.push(name);
      const panels = await a.tab.read(`${PANELS}.length`);
      if (panels > 0 && (await a.tab.read(`Boolean(${closes})`))) {
        opened.push(name);
        // Later than a second tap in the same place.
        await sleep(300);
        await flick(a, await a.spot(closes), way);
        await sleep(150);
        if ((await a.tab.read(`${PANELS}.length`)) >= panels) stuck.push(name);
      }
      await ready();
    }
    say(names.length > 0 && lost.length === 0, `${names.length} buttons in a puzzle, pressed with a finger that slides 20 px as it lifts: ${lost.length > 0 ? `NO ANSWER from ${lost.join(', ')}` : 'all answered'}`);
    say(opened.length > 0 && stuck.length === 0, `${opened.length} of them opened a panel, closed in the same way: ${stuck.length > 0 ? `NOT the one from ${stuck.join(', ')}` : 'all closed'}`);
  },

  async holds() {
    const a = await open(await browser.player());
    await a.go();
    await a.start();
    await a.enter();
    /** All the switches in the row, turned on or off with the puzzle open behind Settings. What they are called. */
    const set = async (on: boolean): Promise<string[]> => {
      await a.tap(MENU);
      await sleep(600);
      await a.tap(`${BUTTONS}.find((b) => /^settings/i.test(b.textContent.trim()))`);
      await sleep(600);
      const names = await a.tab.read(`[...document.querySelectorAll('.setting')].filter((it) => it.textContent.startsWith('Needs a hold')).flatMap((row) => [...row.querySelectorAll('button')]).map((b) => { if ((b.getAttribute('aria-pressed') === 'true') !== ${on}) b.click(); return b.textContent.trim(); })`);
      await a.clear();
      return names;
    };
    const key = (name: string): string => `[...document.querySelectorAll('.play button')].find((b) => b.offsetParent && (b.getAttribute('aria-label') ?? b.textContent).trim().toLowerCase() === '${name.toLowerCase()}')`;
    const said = (): Promise<string> => a.tab.read(`document.querySelector('.toast')?.textContent ?? ''`);
    /** What a press can change: the board, a message, a panel, what is written beside the board. */
    const shown = (): Promise<string> => a.tab.read(`[${PANELS}.length, document.querySelector('.play').innerText, ...[...document.querySelectorAll('.toast')].map((it) => it.textContent), ...${CELLS}.map((c) => c.className + c.textContent)].join('|')`);
    /** What is said about a key, if anything, and whether it did its work. */
    const after = async (press: () => Promise<unknown>): Promise<{ words: string; worked: boolean }> => {
      await a.tab.read(`document.querySelector('.toast')?.remove()`);
      const before = await shown();
      await press();
      await sleep(250);
      const words = await said();
      return { words, worked: !/^Hold |needs Shift/.test(words) && (await shown()) !== before };
    };
    const held = async (on: boolean, at: Spot): Promise<void> => {
      if (touch) await a.finger(0, on ? at : null);
      else await a.tab.raw('Input.dispatchMouseEvent', { type: on ? 'mousePressed' : 'mouseReleased', ...at, button: 'left', clickCount: 1 });
    };
    /** Clear and Undo need something to take away. */
    const ready = async (name: string): Promise<void> => {
      if (/clear|undo/i.test(name)) await a.enter();
    };

    const names = await set(true);
    if (names.length === 0) return;
    const wrongs: string[] = [];
    for (const name of names) {
      await ready(name);
      const asks = await after(() => a.tap(key(name)));
      if (!asks.words.startsWith(`Hold ${name}`)) wrongs.push(`a tap on ${name} ${asks.words ? `says "${asks.words}"` : 'says nothing'}`);
      if (!(await a.tab.read(`${key(name)}.title.includes('(hold)')`))) wrongs.push(`the title of ${name} does not say so`);
      const at = await a.spot(key(name));
      const light = (): Promise<boolean> => a.tab.read(`Boolean(${key(name)}?.matches('.holding'))`);
      const hold = await after(async () => {
        await held(true, at);
        if (!(await light())) wrongs.push(`${name} has no light`);
        await sleep(600);
        if (await light()) wrongs.push(`the light on ${name} stays on`);
        await held(false, at);
      });
      if (!hold.worked) wrongs.push(`${name} does nothing when it is held`);
      await a.clear();
    }
    for (const [name, letter] of [['Hint', 'h'], ['Check', 'c']]) {
      if (!names.includes(name)) continue;
      const { words } = await after(() => a.key(letter, `Key${letter.toUpperCase()}`, letter.toUpperCase().charCodeAt(0)));
      if (words !== `${name} needs Shift+${letter.toUpperCase()}.`) wrongs.push(`${letter} on the keyboard ${words ? `says "${words}"` : 'says nothing'}`);
      await a.clear();
    }
    say(wrongs.length === 0, `${names.join(', ')} set to want a hold in an open puzzle: ${wrongs.join('; ') || 'each asks for it, and works when it is held'}`);

    await set(false);
    const deaf: string[] = [];
    for (const name of names) {
      await ready(name);
      const tapped = await after(() => a.tap(key(name)));
      if (!tapped.worked || (await a.tab.read(`${key(name)}.title.includes('(hold)')`))) deaf.push(name);
      await a.clear();
    }
    say(deaf.length === 0, `and set back: ${deaf.length === 0 ? 'each works on a tap' : `NOT ${deaf.join(', ')}`}`);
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

    const link = `document.querySelector('.main-footer .more-games')`;
    const path = (): Promise<string> => a.tab.read('location.pathname');
    const build = await a.tab.read(`(() => { const it = document.querySelector('.main-footer .build-stamp'); return it?.offsetParent ? it.textContent : 'no build line'; })()`);
    if (await a.tab.read(`!${link}?.offsetParent`)) return say(false, `no link to the other games at the foot of the main page, and ${build}`);
    await a.tap(link);
    await until('another page', 5000, async () => (await path()) !== `/${game.slug}/`).catch(() => {});
    const there = await path();
    const { currentIndex, entries } = await history();
    await a.tab.raw('Page.navigateToHistoryEntry', { entryId: entries[currentIndex - 1].id });
    await until('the main page', 9000, () => a.tab.read(`Boolean(${link})`)).catch(() => {});
    say(there === '/' && (await path()) === `/${game.slug}/` && /^build /.test(build), `"${await a.tab.read(`${link}?.textContent`)}" leads to ${there}, and Back from there to ${await path()}; below it "${build}"`);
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

    // What the browser draws itself, on a PC set to light and on a dark one.
    const drawn: string[] = [];
    for (const press of ['', 'Switch to day']) {
      if (press) await a.tap(icon(press));
      for (const value of ['light', 'dark']) {
        await a.tab.raw('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value }] });
        await sleep(300);
        drawn.push(await a.tab.read(`(() => { const n = document.createElement('i'); n.style.background = 'Canvas'; document.body.append(n); const c = getComputedStyle(n).backgroundColor; n.remove(); return Number(/\\d+/.exec(c)[0]) > 127 ? 'light' : 'dark'; })()`));
      }
    }
    await a.tab.raw('Emulation.setEmulatedMedia', { features: [] });
    await a.tap(icon('Switch to night'));
    await sleep(600);
    say(drawn.join() === 'dark,dark,light,light', `scrollbars on a light and a dark PC: ${drawn[0]} and ${drawn[1]} at night, ${drawn[2]} and ${drawn[3]} by day`);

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
