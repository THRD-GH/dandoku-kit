/**
 * One open copy of a built game, and what a player does with it: start a puzzle, enter
 * something, leave it, solve it. For the scripts that try a whole game. The first argument
 * of the script is the game's dist folder, SIZE the window, and LETTERS=wide gives the page
 * letters as wide as those on GitHub's machines.
 */
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sleep, startBrowser, startHost, until } from './browser.ts';

/** By the two letters in front of a game's keys in storage: its address, and the button that starts a puzzle. */
export const GAMES: Record<string, { slug: string; start: string }> = {
  sv: { slug: 'sudoku', start: `[...document.querySelectorAll('button')].find((b) => /^play random$/i.test(b.textContent.trim()))` },
  ks: { slug: 'killer', start: `document.querySelector('.source.classic')` },
  sd: { slug: 'solduku', start: `document.querySelector('.source')` },
  kk: { slug: 'kakuro', start: `document.querySelector('.level-play')` },
  kc: { slug: 'calcudoku', start: `document.querySelector('.level-play')` },
};

export const dist = resolve(process.argv[2] ?? 'dist');
if (!existsSync(join(dist, 'sw.js'))) throw new Error(`No built game in ${dist}`);
export const prefix = /([a-z]{2})-shell-/.exec(readFileSync(join(dist, 'sw.js'), 'utf8'))?.[1] ?? '';
export const game = GAMES[prefix];
if (!game) throw new Error(`"${prefix}" is no game this script knows`);
/** Solduku has cards instead of digits. */
export const cards = game.slug === 'solduku';
export const [width, height] = (process.env.SIZE ?? '390x844').split('x').map(Number);
export const touch = width < 1000;

// ------------------------------------------------- what to look for on the page

export const PANELS = `[...document.querySelectorAll('.overlay, .shade')]`;
export const BUTTONS = `[...(${PANELS}.pop() ?? document).querySelectorAll('button')].filter((b) => b.offsetParent)`;
export const CELLS = `[...document.querySelectorAll('.play .board .cell')]`;
/** The smallest board is 4 by 4. */
export const ON_BOARD = `${CELLS}.length > 15`;
export const PRINTED = `(c.matches('.given, .clue, .off') || Boolean(c.querySelector('.given')))`;
export const ANSWER = `((c.querySelector('.scard') ?? c.querySelector('.big, .digit'))?.textContent ?? '').trim()`;
export const ENTRIES = `${CELLS}.filter((c) => !${PRINTED} && ${ANSWER}).length`;
export const WIN_BOX = `[...document.querySelectorAll('.overlay .panel, .shade .panel')].find((p) => /solved|complete/i.test(p.textContent))`;
export const RESUME = `${BUTTONS}.find((b) => /unfinished|^resume/i.test(b.textContent.trim()))`;
export const FINISHED = `${BUTTONS}.find((b) => !b.closest('.play') && /^finished (board|deal)/i.test(b.textContent.trim()))`;
export const HAND = `[...document.querySelectorAll('.play .hand-row .pcard:not(.empty):not(.undrawn)')]`;
export const FITS = `(document.querySelector('.play .board .cell.safe') ?? document.querySelector('.play .board .cell.legal'))`;
export const CLOCK = `([...document.querySelectorAll('.play .timer, .play .timerbox, .play .clock')].find((n) => n.offsetParent)?.textContent ?? '').trim()`;
/** The way out of a puzzle, or of the page with the results. */
export const HOME = `['main menu', 'home', 'back to the menu', 'back'].map((name) => [...document.querySelectorAll('#app button')].find((b) => b.offsetParent && (b.getAttribute('aria-label') ?? '').toLowerCase() === name)).find(Boolean)`;
/** The same way out where it is a button with words on it, in a panel. */
export const OUT = `${BUTTONS}.find((b) => /^(main menu|menu|go home)$/i.test(b.textContent.trim()))`;
export const icon = (name: string): string => `[...document.querySelectorAll('#app button')].find((b) => b.offsetParent && b.getAttribute('aria-label') === '${name}')`;
/** What is open over the main page or instead of it, or nothing. */
export const OPEN = `(${ON_BOARD} ? 'a puzzle' : ${PANELS}.length ? '"' + (${PANELS}.pop().querySelector('h2, h3, p')?.textContent.trim().slice(0, 30) ?? 'a panel') + '"' : ${game.start} ? '' : 'another page')`;
/** The button that closes a panel. */
export const DONE = `${BUTTONS}.find((b) => /^(done|close|got it)$/i.test(b.textContent.trim()))`;
/** The button in a puzzle that opens its menu. */
export const MENU = `[...document.querySelectorAll('.play button')].find((b) => b.offsetParent && /^(menu|puzzle menu|this puzzle)$/i.test(b.getAttribute('aria-label') ?? ''))`;
/** The buttons in the panel on top, or on the page, that do not show all of their words. */
export const CUT_OFF = `${BUTTONS}.filter((b) => [b, ...b.querySelectorAll('*')].some((it) => it.clientWidth > 2 && /hidden|clip/.test(getComputedStyle(it).overflowX) && it.scrollWidth > it.clientWidth + 1)).map((b) => b.textContent.trim())`;
/** Every unfinished game in storage. Kakuro keeps them in one table, the others one by one. */
export const KEPT = `Object.keys(localStorage).filter((k) => k.startsWith('${prefix}:v1:save')).flatMap((k) => { const v = JSON.parse(localStorage[k]); return v?.puzzle ? [v] : Object.values(v ?? {}); })`;
export const RESULTS = `Object.values(JSON.parse(localStorage['${prefix}:v1:history'] ?? '{}')).filter((r) => r.finished && (r.bestMs ?? r.bestTimeMs ?? r.bestScore)).length`;
/** The first unfinished game without its times, to see whether anything was done to it. */
export const UNTIMED = `JSON.stringify(${KEPT}[0] ?? null, (k, v) => (/^(savedAt|elapsedMs|selected)$/.test(k) ? undefined : v))`;
/** What a finished board must leave alone. */
export const STORED = `JSON.stringify(Object.keys(localStorage).filter((k) => k.startsWith('${prefix}:') && !/cache|settings/.test(k)).sort().map((k) => [k, localStorage[k]]))`;
/** Panels that can come up by themselves, and the button that is safe to press in each. */
export const HARMLESS = ['Skip tutorial', 'Choose a level', 'Got it', 'Skip', 'Close', 'Done', 'Play on', 'Cancel', 'Keep playing', 'Not now'];

// ------------------------------------------------------------- one open copy

export const folder = mkdtempSync(join(tmpdir(), 'dandoku-kit-play-'));
cpSync(dist, join(folder, game.slug), { recursive: true });
if (process.env.LETTERS === 'wide') {
  const assets = join(folder, game.slug, 'assets');
  for (const name of readdirSync(assets).filter((file) => file.endsWith('.css'))) {
    const css = readFileSync(join(assets, name), 'utf8');
    writeFileSync(join(assets, name), css.replace(/(--font-ui:)[^;}]+/g, '$1Verdana,sans-serif').replace(/(--font-mono:)[^;}]+/g, '$1Courier New,monospace'));
  }
}
export const host = await startHost();
host.root = folder;
export const browser = await startBrowser();

/** The value once it is the one expected, or whatever it still is after eight seconds. Another tab may hear of a change late. */
export async function settles<T>(read: () => Promise<T>, want: T): Promise<T> {
  const end = Date.now() + 8000;
  let value = await read();
  while (value !== want && Date.now() < end) {
    await sleep(100);
    value = await read();
  }
  return value;
}

/** The last entry of a puzzle that is otherwise solved. */
export interface Last {
  cell: number;
  digit: number;
}

/** A tab with the game. Tabs of the same device share what is stored. */
export async function open(device: string) {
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
  /** The fingers that are down, for two thumbs at once or one that slides. */
  const down = new Map<number, { x: number; y: number; id: number }>();
  /** Where this finger is now, or null as it lifts. */
  const finger = async (id: number, at: { x: number; y: number } | null): Promise<void> => {
    const was = down.get(id);
    if (at) down.set(id, { ...at, id });
    else down.delete(id);
    const type = !at ? 'touchEnd' : was ? 'touchMove' : 'touchStart';
    await tab.raw('Input.dispatchTouchEvent', { type, touchPoints: at ? [...down.values()] : was ? [was] : [] });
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
    tab, key, spot, press, finger, tap, tapTwice, clear, answer, entries, kept, settle,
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
        // A tap on the cell that is picked may let go of it.
        if (!(await tab.read(`${CELLS}[${cell}].matches('.sel, .selected')`))) await tap(`${CELLS}[${cell}]`);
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
export type Copy = Awaited<ReturnType<typeof open>>;

/** Leaves a puzzle in storage that lacks one entry, with the main page open. */
export async function nearlySolved(copy: Copy): Promise<Last> {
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
    const cell = solution.findIndex((v, i) => i > Math.min(30, solution.length / 2) && v > 0 && !givens[i]);
    it.values = solution.map((v, i) => (i === cell ? 0 : v));
    (it.pencils ?? it.marks).fill(0);
    if (it.past) it.past = it.future = [];
    localStorage[at] = JSON.stringify(all);
    return { cell, digit: solution[cell] };
  })()`);
  await copy.go();
  return last;
}
