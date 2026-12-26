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
 * It finds out by itself which game it is, uses one browser and takes about two
 * minutes. The cases:
 *
 *   untouched   both pages keep to the window, and a puzzle opened and left without an entry is not kept
 *   closed      a page that is closed still puts its time down
 *   finished    the finished board can be looked at again until another puzzle is started
 *   twice       played in a second tab: the first takes it in and overwrites nothing
 *   solved      solved in a second tab: no other tab offers it, brings it back or loses the result
 *   full        no room in the browser's storage: the entries stay on the board
 *   hurried     a second tap in the same place, after a page has come up or a panel was closed, does nothing
 *   back        Back closes the panel on top, then leaves the puzzle, and only from the main page the game
 *   opens       in the colours it had last. If it does not start it says so, and gives the player a copy of the games
 *
 * SIZE=1366x650 for another window. Below 1000 px wide it is a touch screen.
 * It needs Edge or Chrome; set BROWSER to use another one.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sleep, startBrowser, startHost, until } from './browser.ts';

/** By the two letters in front of a game's keys in storage: its address, and the button that starts a puzzle. */
const GAMES: Record<string, { slug: string; start: string }> = {
  sv: { slug: 'sudoku', start: `[...document.querySelectorAll('button')].find((b) => /^play random$/i.test(b.textContent.trim()))` },
  ks: { slug: 'killer', start: `document.querySelector('.source.classic')` },
  sd: { slug: 'solduku', start: `document.querySelector('.source')` },
  kk: { slug: 'kakuro', start: `document.querySelector('.level-play')` },
};
/** Longer than any run takes. After it the browser is closed, whatever it is doing. */
const LIMIT = 300_000;

const dist = resolve(process.argv[2] ?? 'dist');
if (!existsSync(join(dist, 'sw.js'))) throw new Error(`No built game in ${dist}. Usage: play.ts <the game's dist folder> [case,case]`);
const prefix = /([a-z]{2})-shell-/.exec(readFileSync(join(dist, 'sw.js'), 'utf8'))?.[1] ?? '';
const game = GAMES[prefix];
if (!game) throw new Error(`"${prefix}" is none of the four games`);
/** Solduku has cards instead of digits. */
const cards = game.slug === 'solduku';
const [width, height] = (process.env.SIZE ?? '390x844').split('x').map(Number);
const touch = width < 1000;

// ------------------------------------------------- what to look for on the page

const PANELS = `[...document.querySelectorAll('.overlay, .shade')]`;
const BUTTONS = `[...(${PANELS}.pop() ?? document).querySelectorAll('button')].filter((b) => b.offsetParent)`;
const CELLS = `[...document.querySelectorAll('.play .board .cell')]`;
const ON_BOARD = `${CELLS}.length > 30`;
const PRINTED = `(c.matches('.given, .clue, .off') || Boolean(c.querySelector('.given')))`;
const ANSWER = `((c.querySelector('.scard') ?? c.querySelector('.big, .digit'))?.textContent ?? '').trim()`;
const ENTRIES = `${CELLS}.filter((c) => !${PRINTED} && ${ANSWER}).length`;
const WIN_BOX = `[...document.querySelectorAll('.overlay .panel, .shade .panel')].find((p) => /solved|complete/i.test(p.textContent))`;
const RESUME = `${BUTTONS}.find((b) => /unfinished|^resume/i.test(b.textContent.trim()))`;
const FINISHED = `${BUTTONS}.find((b) => !b.closest('.play') && /^finished (board|deal)/i.test(b.textContent.trim()))`;
const HAND = `[...document.querySelectorAll('.play .hand-row .pcard:not(.empty):not(.undrawn)')]`;
const FITS = `(document.querySelector('.play .board .cell.safe') ?? document.querySelector('.play .board .cell.legal'))`;
const CLOCK = `([...document.querySelectorAll('.play .timer, .play .timerbox, .play .clock')].find((n) => n.offsetParent)?.textContent ?? '').trim()`;
/** The way out of a puzzle, or of the page with the results. */
const HOME = `['main menu', 'home', 'back to the menu', 'back'].map((name) => [...document.querySelectorAll('#app button')].find((b) => b.offsetParent && (b.getAttribute('aria-label') ?? '').toLowerCase() === name)).find(Boolean)`;
/** The same way out where it is a button with words on it, in a panel. */
const OUT = `${BUTTONS}.find((b) => /^(main menu|menu|go home)$/i.test(b.textContent.trim()))`;
const icon = (name: string): string => `[...document.querySelectorAll('#app button')].find((b) => b.offsetParent && b.getAttribute('aria-label') === '${name}')`;
/** What is open over the main page or instead of it, or nothing. */
const OPEN = `(${ON_BOARD} ? 'a puzzle' : ${PANELS}.length ? '"' + (${PANELS}.pop().querySelector('h2, h3, p')?.textContent.trim().slice(0, 30) ?? 'a panel') + '"' : ${game.start} ? '' : 'another page')`;
/** The button that closes a panel. */
const DONE = `${BUTTONS}.find((b) => /^(done|close|got it)$/i.test(b.textContent.trim()))`;
/** The button in a puzzle that opens its menu. */
const MENU = `[...document.querySelectorAll('.play button')].find((b) => b.offsetParent && /^(menu|puzzle menu|this puzzle)$/i.test(b.getAttribute('aria-label') ?? ''))`;
/** Every unfinished game in storage. Kakuro keeps them in one table, the others one by one. */
const KEPT = `Object.keys(localStorage).filter((k) => k.startsWith('${prefix}:v1:save')).flatMap((k) => { const v = JSON.parse(localStorage[k]); return v?.puzzle ? [v] : Object.values(v ?? {}); })`;
const RESULTS = `Object.values(JSON.parse(localStorage['${prefix}:v1:history'] ?? '{}')).filter((r) => r.finished && (r.bestMs ?? r.bestTimeMs ?? r.bestScore)).length`;
/** The first unfinished game without its times, to see whether anything was done to it. */
const UNTIMED = `JSON.stringify(${KEPT}[0] ?? null, (k, v) => (/^(savedAt|elapsedMs|selected)$/.test(k) ? undefined : v))`;
/** What a finished board must leave alone. */
const STORED = `JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith('${prefix}:') && !/cache|settings/.test(k)).sort().map((k) => [k, localStorage[k]]))`;
/** Panels that can come up by themselves, and the button that is safe to press in each. */
const HARMLESS = ['Skip tutorial', 'Choose a level', 'Got it', 'Skip', 'Close', 'Done', 'Play on', 'Cancel', 'Keep playing', 'Not now'];

// ------------------------------------------------------------- one open copy

const folder = mkdtempSync(join(tmpdir(), 'dandoku-kit-play-'));
cpSync(dist, join(folder, game.slug), { recursive: true });
const host = await startHost();
host.root = folder;
const browser = await startBrowser();

/** The value once it is the one expected, or whatever it still is after eight seconds. Another tab may hear of a change late. */
async function settles<T>(read: () => Promise<T>, want: T): Promise<T> {
  const end = Date.now() + 8000;
  let value = await read();
  while (value !== want && Date.now() < end) {
    await sleep(100);
    value = await read();
  }
  return value;
}

/** The last entry of a puzzle that is otherwise solved. */
interface Last {
  cell: number;
  digit: number;
}

/** A tab with the game. Tabs of the same device share what is stored. */
async function open(device: string) {
  const tab = await browser.tab(device);
  await tab.show();
  await tab.raw('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: touch });
  if (touch) await tab.raw('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  /** On a page without the game, so that nothing is stored on the way out afterwards. */
  const settle = async (empty: boolean): Promise<void> => {
    await tab.go(`${host.url}no-such-page/`);
    await sleep(150);
    if (empty) await tab.read('localStorage.clear()');
    await tab.read(`localStorage['${prefix}:v1:settings'] ??= JSON.stringify({ theme: 'day', themeChosen: true, introSeen: true })`);
  };
  await settle(false);

  const key = async (name: string, code = name, number = 0, modifiers = 0): Promise<void> => {
    for (const type of ['rawKeyDown', 'keyUp']) await tab.raw('Input.dispatchKeyEvent', { type, key: name, code, windowsVirtualKeyCode: number, modifiers });
  };
  /** A digit as an answer, not as a small mark: Shift and the key with that digit on it. */
  const answer = (digit: number): Promise<void> => key(' !@#$%^&*('[digit], `Digit${digit}`, 48 + digit, 8);
  /**
   * Near its left end: some rows have a second button on the right. A page wider than
   * its window can slide, and a finger lands on what is seen there.
   */
  const spot = async (element: string): Promise<{ x: number; y: number }> => {
    const at = await tab.read(`(() => { const it = ${element}; if (!it) return null; it.scrollIntoView({ block: 'nearest' }); const r = it.getBoundingClientRect(); const seen = visualViewport; return { x: r.x + Math.min(r.width / 2, 30) - seen.offsetLeft, y: r.y + r.height / 2 - seen.offsetTop }; })()`);
    if (!at) throw new Error(`nothing to press: ${element.slice(0, 120)}`);
    return at;
  };
  const press = async (at: { x: number; y: number }): Promise<void> => {
    if (touch) {
      // The finger comes up by the clock, not when the page has answered: a page that
      // is busy would hold it down, into the next tap.
      const down = tab.raw('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
      await sleep(30);
      await Promise.all([down, tab.raw('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })]);
    } else {
      for (const type of ['mousePressed', 'mouseReleased']) await tab.raw('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    }
  };
  const tap = async (element: string): Promise<void> => press(await spot(element));
  /** Twice in the same place, 0.15 s apart, as a hurried finger does it: without waiting for what the first tap brings up. */
  const tapTwice = async (element: string): Promise<{ x: number; y: number }> => {
    const at = await spot(element);
    const first = press(at);
    await sleep(150);
    await press(at);
    await first;
    return at;
  };
  const clear = async (): Promise<void> => {
    for (let tries = 0; tries < 6 && (await tab.read(`${PANELS}.length > 0`)); tries++) {
      const pressed = await tab.read(`(() => { for (const label of ${JSON.stringify(HARMLESS)}) { const hit = ${BUTTONS}.find((b) => b.textContent.trim() === label || b.getAttribute('aria-label') === label); if (hit) { hit.click(); return true; } } return false; })()`);
      if (!pressed) await key('Escape', 'Escape', 27);
      await sleep(400);
    }
  };
  const entries = (): Promise<number> => tab.read(ENTRIES);
  /** How many entries the stored game has, or none if no game is stored. */
  const kept = (): Promise<number | null> =>
    tab.read(`(() => { const g = ${KEPT}[0]; return g ? (g.placed ?? g.values).filter((v, i) => v && !(g.puzzle.givens ?? [])[i]).length : null; })()`);

  return {
    tab, key, spot, press, tap, tapTwice, clear, answer, entries, kept, settle,
    results: (): Promise<number> => tab.read(RESULTS),
    /** How wide the page is, with the first things that stick out if it does not keep to the window. */
    wide: (): Promise<{ page: number; out: string }> =>
      tab.read(`(() => {
        const page = document.documentElement.scrollWidth;
        const out = page > ${width} ? [...document.querySelectorAll('button, p, h1, h2, input, canvas, svg')].filter((it) => it.getBoundingClientRect().right > ${width} + 0.5) : [];
        return { page, out: out.slice(0, 3).map((it) => it.textContent.trim().slice(0, 20) || it.getAttribute('class')).join(', ') };
      })()`),
    /** The button on the main page that goes on with a game, in its own words, or nothing. */
    offers: (): Promise<string> => tab.read(`${RESUME}?.textContent.trim() ?? ''`),
    offersFinished: (): Promise<boolean> => tab.read(`Boolean(${FINISHED})`),
    look: async () => ({ board: await tab.read(`${CELLS}.map((c) => ${ANSWER}).join()`), clock: await tab.read(CLOCK), stored: await tab.read(STORED) }),
    async go(): Promise<void> {
      await tab.go('about:blank');
      await tab.go(`${host.url}${game.slug}/`);
      await until('the main page', 20_000, () => tab.read(`document.querySelector('#app')?.childElementCount > 0`));
      await sleep(400);
      await clear();
    },
    async start(): Promise<void> {
      await tap(game.start);
      await until('a puzzle', 30_000, () => tab.read(ON_BOARD));
      await sleep(500);
      await clear();
    },
    async resume(): Promise<void> {
      await tap(RESUME);
      await until('the puzzle that was left', 9000, () => tab.read(ON_BOARD));
      await sleep(400);
      await clear();
    },
    /** One more entry: a digit in an empty cell, or in Solduku a card that fits. */
    async enter(): Promise<void> {
      const before = await entries();
      if (cards) {
        if (!(await tab.read(`${HAND}.length`))) {
          await tap(`document.querySelector('.play .deckpile')`);
          await sleep(700);
        }
        for (let i = 0; i < 7 && !(await tab.read(`Boolean(${FITS})`)); i++) {
          await tap(`${HAND}[${i}]`);
          await sleep(200);
        }
        await tap(FITS);
        await sleep(300);
        await clear();
      } else {
        const cell = await tab.read(`${CELLS}.findIndex((c, i) => i > 8 && !${PRINTED} && !${ANSWER})`);
        await tap(`${CELLS}[${cell}]`);
        await sleep(150);
        for (const digit of [5, 1, 9]) {
          await answer(digit);
          await sleep(150);
          if ((await entries()) > before) break;
        }
      }
      await until('one more entry on the board', 3000, async () => (await entries()) === before + 1);
      // The game stores it 0.4 s later.
      await sleep(700);
    },
    /** Up to the win box, and past it unless it is to stay. */
    async solve({ cell, digit }: Last, stay = false): Promise<void> {
      if (cards) await tap(`${HAND}[0]`);
      await sleep(200);
      if (cards || !(await tab.read(`${CELLS}[${cell}].matches('.sel, .selected')`))) await tap(`${CELLS}[${cell}]`);
      await sleep(200);
      if (!cards) await answer(digit);
      await until('the win box', 9000, () => tab.read(`Boolean(${WIN_BOX})`));
      // It takes no Escape in its first 0.4 s.
      await sleep(700);
      if (stay) return;
      await key('Escape', 'Escape', 27);
      await until('the win box closes', 3000, () => tab.read(`!${WIN_BOX}`));
    },
    /** Out by the phone's own way, Back, and past the question if there is one. */
    async leave(): Promise<void> {
      for (let tries = 0; tries < 5 && (await tab.read(ON_BOARD)); tries++) {
        await clear();
        await tab.read('history.back()');
        await sleep(600);
        await tab.read(`${PANELS}.length > 0 && ${BUTTONS}.find((b) => /leave|main menu|yes|go/i.test(b.textContent))?.click()`);
        await sleep(300);
      }
      if (await tab.read(ON_BOARD)) throw new Error('Back does not lead to the main page');
    },
    /** In front of the other tabs again, and past the pause screen where the game has one. */
    async comeBack(): Promise<void> {
      await tab.show();
      await sleep(600);
      if (await tab.read(`Boolean(document.querySelector('.paused h2'))`)) await key('Escape', 'Escape', 27);
      await until('the pause ends', 3000, () => tab.read(`!document.querySelector('.paused h2')`));
    },
  };
}
type Copy = Awaited<ReturnType<typeof open>>;

/** Leaves a puzzle in storage that lacks one entry, with the main page open. */
async function nearlySolved(copy: Copy): Promise<Last> {
  await copy.go();
  if (cards) {
    // A deal played by hand up to its last card.
    const deal = JSON.parse(readFileSync(new URL('./solduku-deal.json', import.meta.url), 'utf8')) as { cell: number; stored: Record<string, string> };
    await copy.tab.read(`Object.assign(localStorage, ${JSON.stringify(deal.stored)}) && 1`);
    await copy.go();
    return { cell: deal.cell, digit: 0 };
  }
  await copy.start();
  await copy.enter();
  await copy.leave();
  const last: Last = await copy.tab.read(`(() => {
    const at = Object.keys(localStorage).find((k) => k.startsWith('${prefix}:v1:save'));
    const all = JSON.parse(localStorage[at]);
    const it = all.puzzle ? all : Object.values(all)[0];
    const { solution, givens = [] } = it.puzzle;
    const cell = solution.findIndex((v, i) => i > 30 && v > 0 && !givens[i]);
    it.values = solution.map((v, i) => (i === cell ? 0 : v));
    (it.pencils ?? it.marks).fill(0);
    if (it.past) it.past = it.future = [];
    localStorage[at] = JSON.stringify(all);
    return { cell, digit: solution[cell] };
  })()`);
  await copy.go();
  return last;
}

// ----------------------------------------------------------------- the cases

let wrong = 0;
const say = (ok: boolean, line: string): void => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${game.slug.padEnd(8)} ${line}`);
  if (!ok) wrong += 1;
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
    // The games go over to the kit's file one by one. Until then each has its own way.
    if (!existsSync(join(dist, '..', 'src', 'kit', 'back.ts'))) return say(true, 'Back was not tried: the game does not use web/back.ts');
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

      // The copy, back in by the game's own Import.
      await a.tab.read(`(() => { HTMLInputElement.prototype.click = function () { const box = new DataTransfer(); box.items.add(new File([${JSON.stringify(copy)}], 'backup.json', { type: 'application/json' })); this.files = box.files; this.dispatchEvent(new Event('change')); }; })()`);
      await a.tap(icon('Settings'));
      await sleep(600);
      await a.tab.read(`(() => { ${BUTTONS}.find((b) => b.textContent.trim() === 'Game')?.click(); })()`);
      await sleep(300);
      for (const words of ['Import data', 'Choose file']) {
        const it = `${BUTTONS}.find((b) => b.textContent.trim() === '${words}')`;
        // Clear of the bar at the foot of the panel.
        await a.tab.read(`${it}?.scrollIntoView({ block: 'center' })`);
        await a.tap(it);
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
