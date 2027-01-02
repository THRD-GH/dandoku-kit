/**
 * Presses every button of a built game, on every page and in every panel it finds. For the
 * scripts that hold two builds of a game against each other.
 *
 * Each press is a real one, with a finger, or with the mouse in a wide window. The way there
 * is walked by script. After a press it goes back with Escape if that leaves everything as it
 * was, and otherwise opens the game anew. Every build gets the same stored games and the same
 * chance, so what comes of a press has to be the same in all of them.
 *
 * ONLY='main page > Settings' for one branch. Each build gets three browsers, or as many as
 * BROWSERS says.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleep, startBrowser, startHost, until } from './browser.ts';
import { ANSWER, CELLS, PRINTED, browser, cards, folder, game, height, host, nearlySolved, open, prefix, touch, width } from './player.ts';

const { ONLY = '', BROWSERS = '3' } = process.env;
/** From the main page into a puzzle, into its menu, into Settings, and there every button once. */
const DEPTH = 4;
const EMPTY = `${CELLS}.find((c) => !${PRINTED} && !${ANSWER})`;
type Tab = Awaited<ReturnType<Awaited<ReturnType<typeof startBrowser>>['tab']>>;

// ---------------------------------------------------------- what is on the page

/** What can be pressed on top of everything, by names that hold for both builds. */
const LOOK = `(() => {
  const words = (n) => ((n.getAttribute('aria-label') ?? '').trim() || n.textContent.trim() || n.getAttribute('title') || n.getAttribute('type') || n.tagName).replace(/\\s+/g, ' ').replace(/\\d+/g, (n, at, all) => (all === n && n.length === 1 ? n : '#')).slice(0, 44);
  const kind = (n) => [...n.classList].filter((c) => /^(cell|pcard|deckpile|empty|undrawn|given|clue|off|sel|selected|legal|safe)$/.test(c)).sort().join('.');
  const shown = (n) => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const panels = [...document.querySelectorAll('.overlay, .shade')];
  const top = panels.at(-1) ?? document.body;
  const count = new Map();
  const things = [];
  for (const node of top.querySelectorAll('button, a[href], input, select, summary, [tabindex="0"], .play .board .cell')) {
    if (!shown(node) || node.disabled) continue;
    const card = node.matches('.pcard, .cell');
    const name = card ? '[' + kind(node) + ']' : words(node) + (node.matches('input, select, a, summary') ? ' <' + node.tagName.toLowerCase() + '>' : '');
    const nth = (count.get(name) ?? 0) + 1;
    count.set(name, nth);
    // Of a row that is all the same, such as levels or days, the first two.
    if (nth <= (node.matches('.cell') ? 1 : 2)) things.push({ name: name + (nth > 1 ? ' (2)' : ''), node, card });
  }
  const page = document.querySelectorAll('.play .board .cell').length > 15 ? 'puzzle' : document.querySelector('#app')?.firstElementChild?.className ?? '';
  const title = (p) => words(p.querySelector('h2, h3') ?? p.querySelector('p') ?? p);
  return { page, panels: panels.map(title), things };
})()`;
/** The same as something to compare. */
const STATE = `(() => {
  const { page, panels, things } = ${LOOK};
  const plain = (s) => (s ?? '').replace(/\\d+/g, '#');
  const cells = [...document.querySelectorAll('.play .board .cell')];
  const at = things.findIndex(({ node }) => node === document.activeElement);
  // The same panel for another belt is the same place.
  const anyBelt = (value) => JSON.stringify(value).replace(/White|Yellow|Green|Blue|Brown|Black|#(st|nd|rd|th) (Kyū|Dan)/g, 'a belt');
  return {
    place: anyBelt([page, panels]),
    key: anyBelt([page, panels, things.filter(({ card }) => !card).map(({ name }) => name)]),
    things: things.map(({ name }) => name),
    panels: panels.length,
    seen: {
      page,
      panels,
      'switched on': things.filter(({ node }) => node.matches('.on, .active, .sel, .selected, [aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], :checked')).map(({ name }) => name),
      // A panel or its first button: a second Enter is all that tells them apart.
      keyboard: at > 0 || (at === 0 && panels.length === 0) ? things[at].name : at === 0 || document.activeElement?.closest('.overlay, .shade') ? 'the panel' : '',
      colours: document.documentElement.dataset.theme,
      message: [...document.querySelectorAll('.toast')].filter((n) => Number(getComputedStyle(n).opacity) > 0.5).map((n) => plain(n.textContent)).join(),
      address: location.pathname + plain(location.search) + plain(location.hash),
      board: cells.map((c) => c.textContent.trim()).join('.'),
      cursor: cells.findIndex((c) => c.matches('.sel, .selected')),
      cards: document.querySelectorAll('.play .pcard:not(.empty):not(.undrawn)').length,
      paused: Boolean(document.querySelector('.paused')),
    },
  };
})()`;

interface Seen {
  /** The page and its open panels. */
  place: string;
  /** With all that can be pressed there. */
  key: string;
  things: string[];
  /** How many are open. */
  panels: number;
  seen: Record<string, unknown>;
}
interface Place {
  name: string;
  /** What to press to get there, and what the page looks like after each. */
  way: { thing: string; key: string }[];
  things: string[];
}
/** A page is done in parts, so that all browsers have as much to do. */
const PART = 6;
/** All that is seen of a place, wherever the keyboard is. */
const looksLike = ({ key, seen }: Seen): string => JSON.stringify([key, { ...seen, keyboard: '' }]);

// ------------------------------------------------------------ a player's device

/** What is stored for somebody who has solved a puzzle, and lacks one entry in the next. It closes the browser that found it out. */
export async function played(): Promise<Record<string, string>> {
  try {
    return await play();
  } finally {
    await browser.stop();
    host.stop();
    rmSync(folder, { recursive: true, force: true });
  }
}

async function play(): Promise<Record<string, string>> {
  const copy = await open(await browser.player());
  const last = await nearlySolved(copy);
  await copy.resume();
  await copy.solve(last);
  await copy.leave();
  if (cards) {
    const { stored } = JSON.parse(readFileSync(new URL('./solduku-deal.json', import.meta.url), 'utf8')) as { stored: Record<string, string> };
    for (const [key, value] of Object.entries(stored)) if (key.includes(':save')) await copy.tab.read(`(localStorage[${JSON.stringify(key)}] = ${JSON.stringify(value)}, 1)`);
  } else {
    await nearlySolved(copy);
    await copy.resume();
    // An entry taken out and put back, so that there is something to undo.
    const other = `${CELLS}.find((c, i) => i > 8 && !${PRINTED} && ${ANSWER})`;
    const digit = Number(await copy.tab.read(`((c) => ${ANSWER})(${other})`));
    const at = await copy.tab.read(`${CELLS}.indexOf(${other})`);
    await copy.tap(`${CELLS}[${at}]`);
    await sleep(200);
    await copy.key('Delete', 'Delete', 46);
    await sleep(200);
    await copy.answer(digit);
    await sleep(900);
    await copy.leave();
  }
  await sleep(500);
  return copy.tab.read(`Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith('${prefix}:')).map((k) => [k, localStorage[k]]))`);
}

interface Saved {
  id: { number: number };
  puzzle?: { number?: number };
  savedAt?: number;
}

/** The same with a second game unfinished: the main page then asks which to go on with. */
function withAnother(stored: Record<string, string>): Record<string, string> | null {
  /** The next number, an hour older. */
  const another = ([key, one]: [string, Saved]): [string, Saved] => {
    const number = one.id.number + 1;
    const puzzle = one.puzzle?.number ? { ...one.puzzle, number } : one.puzzle;
    return [key.replace(/\d+$/, String(number)), { ...one, id: { ...one.id, number }, puzzle, savedAt: (one.savedAt ?? 0) - 3_600_000 }];
  };
  const own = Object.keys(stored).find((it) => it.startsWith(`${prefix}:v1:save:`));
  if (own) {
    const [key, other] = another([own, JSON.parse(stored[own])]);
    return { ...stored, [key]: JSON.stringify(other) };
  }
  // Two games keep them all in one table.
  const table = `${prefix}:v1:save`;
  const [first] = Object.entries(JSON.parse(stored[table] ?? '{}') as Record<string, Saved>);
  return first ? { ...stored, [table]: JSON.stringify(Object.fromEntries([first, another(first)])) } : null;
}

// --------------------------------------------------------------------- the walk

/**
 * All that came of every press, by the way there. `stored` is what the player has on the device, and
 * `see` is called after each press, with the page as it then is.
 */
export async function walk(build: string, stored: Promise<Record<string, string>>, see: (name: string, tab: Tab) => Promise<void>): Promise<{ found: Map<string, string>; errors: string[] }> {
  const root = mkdtempSync(join(tmpdir(), 'dandoku-kit-compare-'));
  cpSync(build, join(root, game.slug), { recursive: true });
  const here = await startHost();
  here.root = root;
  const browsers = await Promise.all(Array.from({ length: Number(BROWSERS) }, () => startBrowser()));
  const found = new Map<string, string>();
  const errors: string[] = [];
  try {
    const kept = await stored;
    const hands = await Promise.all(browsers.map(async (one) => {
      const tab = await one.tab();
      await tab.show();
      await tab.raw('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
      if (touch) await tab.raw('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await tab.raw('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await tab.raw('Page.setDownloadBehavior', { behavior: 'deny' });
      await tab.willPick('');
      const before = (stored: Record<string, string>): Promise<{ identifier: string }> => tab.raw('Page.addScriptToEvaluateOnNewDocument', { source: `
        if (location.pathname.startsWith('/${game.slug}/')) {
          // Puzzles that this browser has made already stay, or it would do nothing but make them.
          const made = localStorage['${prefix}:v1:cache'];
          localStorage.clear();
          Object.assign(localStorage, ${JSON.stringify(stored)}, made && { '${prefix}:v1:cache': made });
          let seed;
          (window.sameChance = () => { seed = 7; })();
          Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
          delete Navigator.prototype.serviceWorker;
          history.scrollRestoration = 'manual';
          // Nothing in a picture may depend on when it was taken.
          addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; } .timer, .timerbox, .clock { visibility: hidden !important; font-family: monospace !important; }';
            document.head.append(style);
          });
          // On a busy computer a press takes its time to get here, and the click after it too.
          addEventListener('pointerup', () => setTimeout(() => { window.arrived = true; }, 50), true);
        }` });
      const { identifier } = await before(kept);
      /** From here on the player has these games and no others. */
      const give = async (stored: Record<string, string>): Promise<void> => {
        await tab.raw('Page.removeScriptToEvaluateOnNewDocument', { identifier });
        await before(stored);
      };
      const state = (): Promise<Seen> => tab.read(STATE);
      let pressed = 0;
      /** Once it no longer changes. A puzzle that is being made can only be called off: wait for it. */
      const still = async (): Promise<Seen> => {
        const since = Date.now();
        let last = await state();
        for (;;) {
          await sleep(100);
          const now = await state();
          const making = now.things.join() === 'Cancel';
          if (!making && JSON.stringify(now) === JSON.stringify(last)) return now;
          if (Date.now() - since > (making ? 60_000 : 9000)) return now;
          last = now;
        }
      };
      const start = async (): Promise<Seen> => {
        // The page that is left would store its game after the new one has been given its own.
        await tab.read('Storage.prototype.setItem = () => {}, 1');
        await tab.go(`${here.url}${game.slug}/`);
        await until('the main page', 15_000, () => tab.read(`document.readyState === 'complete' && ${LOOK}.things.length > 3`));
        return still();
      };
      /**
       * On to a place, from the stop on the way that the player is at. `trail` is what each
       * stop looked like the first time.
       */
      const follow = async (way: Place['way'], trail: string[], from: number, patience = 30_000): Promise<Seen> => {
        for (const { thing, key } of way.slice(from)) {
          await tab.read('sameChance(), 1');
          const button = `${LOOK}.things.find(({ name }) => name === ${JSON.stringify(thing)})?.node`;
          await until(`the button ${thing}`, 5000, () => tab.read(`Boolean(${button})`));
          // On its own, because `until` asks again if the answer takes long, as after a hint.
          await tab.read(`(${button}.click(), 1)`);
          await until(`what ${thing} led to before`, patience, async () => (await state()).key === key);
          // With the empty cell picked, so that a digit has somewhere to go.
          if (!thing.startsWith('[')) await tab.read(`${LOOK}.panels.length === 0 && ${EMPTY}?.matches(':not(.sel):not(.selected)') && ${EMPTY}.click()`);
          from++;
          trail[from] ??= looksLike(await still());
          // One that opens by itself may not listen at once.
          if ((await state()).panels > 0) pressed = Date.now();
        }
        // And the next press may not be taken for a second tap.
        await sleep(Math.max(0, pressed + 450 - Date.now()));
        return still();
      };
      const anew = async (way: Place['way'], trail: string[]): Promise<Seen> => {
        const first = await start();
        trail[0] ??= looksLike(first);
        return follow(way, trail, 0);
      };
      /** Back to the place after a press, the short way if there is one. If not, the game has to be opened anew. */
      const back = async (now: Seen, way: Place['way'], trail: string[]): Promise<Seen | null> => {
        if (looksLike(now) === trail[way.length]) return now;
        for (let seen = now; ; ) {
          const at = trail.lastIndexOf(looksLike(seen));
          if (at >= 0) {
            const there = await follow(way, trail, at, 3000);
            return looksLike(there) === trail[way.length] ? there : null;
          }
          if (seen.panels === 0) return null;
          for (const type of ['keyDown', 'keyUp']) await tab.raw('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
          const next = await still();
          if (next.panels >= seen.panels) return null;
          seen = next;
        }
      };
      const down = (): void => void (pressed = Date.now());
      return { tab, give, still, start, anew, back, down };
    }));

    const press = async ({ tab, still, down }: (typeof hands)[number], before: Seen, thing: string): Promise<Seen | string> => {
      const at = await tab.read(`(async () => {
        const it = ${LOOK}.things.find(({ name }) => name === ${JSON.stringify(thing)})?.node;
        if (!it) return null;
        sameChance();
        window.arrived = false;
        // From the top, wherever the press before this one has left the page.
        for (const node of document.querySelectorAll('*')) if (node.scrollTop) node.scrollTop = 0;
        it.scrollIntoView({ block: 'center' });
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const r = it.getBoundingClientRect();
        return { x: r.x + Math.min(r.width / 2, 40), y: r.y + r.height / 2 };
      })()`);
      if (!at) return 'not there any more';
      tab.happened.length = 0;
      down();
      if (touch) {
        await tab.raw('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
        await sleep(40);
        await tab.raw('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        for (const type of ['mousePressed', 'mouseReleased']) await tab.raw('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
      }
      await until('the press to arrive', 10_000, () => tab.read('window.arrived'));
      const now = await still();
      // Something may be on its way: the box after a win takes half a second.
      if (now.seen.board === before.seen.board && JSON.stringify(now.seen) !== JSON.stringify(before.seen)) return now;
      await sleep(500);
      return still();
    };

    const visit = async (hand: (typeof hands)[number], { name, way, things }: Place, after: Map<string, Seen>): Promise<void> => {
      let here: Seen | null = null;
      const trail: string[] = [];
      for (const thing of things) {
        const what = `${name} > ${thing}`;
        if (!what.startsWith(ONLY) && !ONLY.startsWith(what)) continue;
        try {
          here ??= await hand.anew(way, trail);
          const now: Seen | string = await press(hand, here, thing);
          const outside = hand.tab.happened.map((one) => one.replace(/\d+/g, '#'));
          found.set(what, typeof now === 'string' ? now : JSON.stringify({ ...now.seen, 'to press': now.things, outside }));
          if (typeof now !== 'string') after.set(what, now);
          await see(what, hand.tab);
          // The short way may be gone: a second press on Hint gives the next hint, not the same one.
          here = typeof now === 'string' ? null : await hand.back(now, way, trail).catch(() => null);
        } catch (error) {
          found.set(what, `did not work: ${(error as Error).message.slice(0, 120)}`);
          here = null;
        }
      }
    };

    const first = await hands[0].start();
    /** Every button once on each page and in each panel, however the player has come there. */
    const taken = new Set<string>();
    const fresh = ({ place, things }: Seen): string[] => things.filter((thing) => !taken.has(place + thing) && taken.add(place + thing));
    let level: Place[] = [{ name: 'main page', way: [], things: fresh(first) }];
    for (let depth = 0; depth < DEPTH && level.length > 0; depth++) {
      const after = new Map<string, Seen>();
      const parts = level.flatMap((place) => Array.from({ length: Math.ceil(place.things.length / PART) }, (_, i) => ({ ...place, things: place.things.slice(i * PART, (i + 1) * PART) })));
      await Promise.all(hands.map(async (hand) => {
        for (let part = parts.shift(); part; part = parts.shift()) await visit(hand, part, after);
      }));
      const reached = level.flatMap(({ name, way, things }) => things.flatMap((thing) => {
        const now = after.get(`${name} > ${thing}`);
        return now ? [{ name: `${name} > ${thing}`, way: [...way, { thing, key: now.key }], now }] : [];
      }));
      // The fullest board comes first: the puzzle that lacks one entry, and not a new one.
      const filled = ({ now }: (typeof reached)[number]): number => String(now.seen.board).length;
      reached.sort((x, y) => filled(y) - filled(x));
      level = reached.map(({ name, way, now }) => ({ name, way, things: fresh(now) })).filter(({ things }) => things.length > 0);
    }
    const two = withAnother(kept);
    if (two) {
      await hands[0].give(two);
      const name = 'main page with two unfinished games';
      const resume = (await hands[0].start()).things.find((thing) => /unfinished|resume/i.test(thing)) ?? 'Resume';
      const after = new Map<string, Seen>();
      await visit(hands[0], { name, way: [], things: [resume] }, after);
      const list = after.get(`${name} > ${resume}`);
      if (list) await visit(hands[0], { name: `${name} > ${resume}`, way: [{ thing: resume, key: list.key }], things: list.things }, after);
    }
    for (const { tab } of hands) errors.push(...tab.errors);
  } finally {
    await Promise.all(browsers.map((one) => one.stop()));
    here.stop();
    rmSync(root, { recursive: true, force: true });
  }
  return { found, errors };
}
