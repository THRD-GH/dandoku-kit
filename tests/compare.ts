/**
 * Presses every button of a game in two builds of it, and says where they differ. For a
 * change that nobody should notice, such as another way of taking a tap.
 *
 *   node tests/compare.ts <dist before> <dist after>
 *
 * From the main page it goes into every page and panel it finds. Each press is a real one,
 * with a finger, or with the mouse in a wide window. The way there is walked by script.
 * After a press it goes back with Escape if that leaves everything as it was, and otherwise
 * opens the game anew. Both builds get the same stored games and the same chance, so what
 * comes of a press has to be the same: the page and the panels, what can be pressed on them,
 * the board, messages, colours, windows for a file and downloads, and how all of it looks.
 * Where it does not look the same, both pictures go into the folder PICTURES, if there is one.
 * The browser now and then leaves a block of 8 by 4 coloured points in a picture, never twice
 * in the same place. Such a block is named on a line of its own and is no difference.
 *
 * SIZE=1366x650 for another window, ONLY='main page > Settings' for one branch. Each build
 * gets three browsers, or as many as BROWSERS says. It takes about three minutes.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { sleep, startBrowser, startHost, until } from './browser.ts';
import { ANSWER, CELLS, PRINTED, browser, cards, dist, folder, game, height, host, nearlySolved, open, prefix, touch, width } from './player.ts';

const after = resolve(process.argv[3] ?? '');
if (!process.argv[3] || !existsSync(join(after, 'sw.js'))) throw new Error('Usage: compare.ts <dist before> <dist after>');
const { ONLY = '', BROWSERS = '3', PICTURES = '' } = process.env;
/** From the main page into a puzzle, into its menu, into Settings, and there every button once. */
const DEPTH = 4;
const EMPTY = `${CELLS}.find((c) => !${PRINTED} && !${ANSWER})`;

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
  const page = document.querySelectorAll('.play .board .cell').length > 30 ? 'puzzle' : document.querySelector('#app')?.firstElementChild?.className ?? '';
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

/** Takes off the page which build it is, as "build 219b95b · 26 Dec 2026, 18:44", and how long the player has played. */
const TIMELESS = `(() => {
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) texts.currentNode.data = texts.currentNode.data.replace(/[0-9a-f]{7}[+]? · [0-9]+ [A-Za-z]+ [0-9]{4}, [0-9]{2}:[0-9]{2}/, 'this one').replace(/[0-9]+:[0-9]{2}|[(][0-9]+s[)]/g, (time) => time.replace(/[0-9]/g, '0'));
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

/** What is stored for somebody who has solved a puzzle, and lacks one entry in the next. */
async function played(): Promise<Record<string, string>> {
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

// --------------------------------------------------------------------- the walk

async function walk(build: string, kept: Promise<Record<string, string>>): Promise<{ found: Map<string, string>; pictures: Map<string, string>; errors: string[] }> {
  const root = mkdtempSync(join(tmpdir(), 'dandoku-kit-compare-'));
  cpSync(build, join(root, game.slug), { recursive: true });
  const here = await startHost();
  here.root = root;
  const browsers = await Promise.all(Array.from({ length: Number(BROWSERS) }, () => startBrowser()));
  const found = new Map<string, string>();
  const pictures = new Map<string, string>();
  const errors: string[] = [];
  try {
    const stored = await kept;
    const hands = await Promise.all(browsers.map(async (one) => {
      const tab = await one.tab();
      await tab.show();
      await tab.raw('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: touch });
      if (touch) await tab.raw('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await tab.raw('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await tab.raw('Page.setDownloadBehavior', { behavior: 'deny' });
      await tab.willPick('');
      await tab.raw('Page.addScriptToEvaluateOnNewDocument', { source: `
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
      return { tab, still, start, anew, back, down };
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
          await hand.tab.read(TIMELESS);
          pictures.set(what, (await hand.tab.raw('Page.captureScreenshot', { format: 'png' })).data);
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
    for (const { tab } of hands) errors.push(...tab.errors);
  } finally {
    await Promise.all(browsers.map((one) => one.stop()));
    here.stop();
    rmSync(root, { recursive: true, force: true });
  }
  return { found, pictures, errors };
}

/** Where two pictures differ, or nothing. A shadow is not drawn the same to the last shade every time. */
const unlike = (tab: { read(code: string): Promise<string> }, one: string, other: string): Promise<string> => tab.read(`(async () => {
  const [p, q] = await Promise.all(${JSON.stringify([one, other])}.map(async (data) => {
    const image = new Image();
    image.src = 'data:image/png;base64,' + data;
    await image.decode();
    const on = new OffscreenCanvas(image.width, image.height).getContext('2d');
    on.drawImage(image, 0, 0);
    return on.getImageData(0, 0, image.width, image.height);
  }));
  const across = [], down = [];
  for (let i = 0; i < p.data.length; i += 4) {
    if ([0, 1, 2].reduce((sum, n) => sum + Math.abs(p.data[i + n] - q.data[i + n]), 0) < 9) continue;
    across.push((i / 4) % p.width);
    down.push(Math.floor(i / 4 / p.width));
  }
  const [left, right] = [Math.min, Math.max].map((most) => across.reduce((x, y) => most(x, y), across[0]));
  return across.length ? across.length + ' points from ' + left + ',' + down[0] + ' to ' + right + ',' + down.at(-1) : '';
})()`);

// -------------------------------------------------------------- the two builds

const since = Date.now();
const kept = played().finally(async () => {
  await browser.stop();
  host.stop();
  rmSync(folder, { recursive: true, force: true });
});
const [was, is] = await Promise.all([walk(dist, kept), walk(after, kept)]);

/** The same difference in many places is one line. */
const differences = new Map<string, string[]>();
const differs = (what: string, name: string): void => void differences.set(what, [...(differences.get(what) ?? []), name]);
const short = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value) ?? 'nothing').slice(0, 260);
const presses = new Set([...was.found.keys(), ...is.found.keys()]);
const looksOther: { name: string; where: string }[] = [];
/** One small block, and in no other picture at the same place: left there by the browser. */
const stray = ({ where }: { where: string }): boolean => {
  const [points, left, top, right, bottom] = (where.match(/\d+/g) ?? []).map(Number);
  return points <= 32 && right - left < 8 && bottom - top < 4 && looksOther.filter((other) => other.where === where).length === 1;
};
let same = 0;
const eyes = await startBrowser();
const beside = await eyes.tab();
for (const name of presses) {
  const [x, y] = [was.found.get(name) ?? 'not found', is.found.get(name) ?? 'not found'];
  // A press that came to nothing in both builds has compared nothing.
  if (x === y && x.startsWith('{')) {
    const [one, other] = [was.pictures.get(name) ?? '', is.pictures.get(name) ?? ''];
    const where = one === other ? '' : await unlike(beside, one, other);
    if (where) looksOther.push({ name, where });
    else same++;
    continue;
  }
  if (!x.startsWith('{') || !y.startsWith('{')) {
    differs(`before: ${short(x)}\n    now:    ${short(y)}`, name);
    continue;
  }
  const [p, q] = [JSON.parse(x), JSON.parse(y)] as Record<string, unknown>[];
  for (const part of Object.keys(p)) {
    if (JSON.stringify(p[part]) !== JSON.stringify(q[part])) differs(`${part}\n    before: ${short(p[part])}\n    now:    ${short(q[part])}`, name);
  }
}
await eyes.stop();
const [left, other] = [looksOther.filter(stray), looksOther.filter((one) => !stray(one))];
same += left.length;
if (PICTURES) {
  mkdirSync(PICTURES, { recursive: true });
  other.forEach(({ name }, i) => {
    for (const [when, { pictures }] of [['before', was], ['now', is]] as const) writeFileSync(join(PICTURES, `${i + 1} ${when}.png`), Buffer.from(pictures.get(name) ?? '', 'base64'));
  });
}
for (const [what, names] of differences) console.log(`  ${what}\n    after:  ${names.slice(0, 3).join('\n            ')}${names.length > 3 ? `\n            and ${names.length - 3} more` : ''}`);
if (other.length > 0) console.log(`  how it looks\n${other.map(({ name, where }, i) => `    ${String(i + 1).padStart(3)}  ${where}, after ${name}`).join('\n')}`);
for (const { name, where } of left) console.log(`  left by the browser, not counted: ${where}, after ${name}`);
for (const [when, { errors }] of [['before', was], ['now', is]] as const) if (errors.length > 0) console.log(`  errors on the page ${when}: ${[...new Set(errors)].join(' | ')}`);
const pages = [...was.found.keys()].filter((name) => [...was.found.keys()].some((other) => other.startsWith(`${name} > `))).length + 1;
console.log(`${game.slug} at ${width}x${height}: ${presses.size} presses on ${pages} pages and panels, ${same} the same, ${presses.size - same} not, ${Math.round((Date.now() - since) / 1000)} s`);
process.exitCode = same === presses.size && is.errors.length <= was.errors.length ? 0 : 1;
