/**
 * A page in a real browser with nothing on it but the kit's own files, for the parts
 * that only a browser can try: fingers, the mouse, the keyboard and the Back button.
 *
 * A test builds what it needs with a function that runs in the page, where the kit's
 * files are together in `kit` and `log` is a list to write to.
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sleep, startBrowser, startHost, until } from './browser.ts';

const WEB = new URL('../web/', import.meta.url);
const FILES = ['words', 'dom', 'taps', 'panels', 'back', 'stored', 'updates', 'icons', 'theme', 'settings', 'holds', 'unfinished', 'number-picker', 'keep-clear', 'rewind', 'footer'];
/** Buttons and panels where the test puts them, and the least that they need to be seen. */
const PLACES = `
  html, body { margin: 0; overscroll-behavior: none; user-select: none; }
  button, input { position: absolute; box-sizing: border-box; width: 80px; height: 60px; touch-action: manipulation; }
  .overlay { position: fixed; inset: 0; background: rgb(0 0 0 / 0.3); }
  .panel { position: absolute; left: 20px; top: 200px; width: 320px; height: 300px; background: white; }`;
const html = (style: string): string => `<!doctype html>
<title>The kit</title>
<meta name="viewport" content="width=device-width">
<style>${style}</style>
<div id="app"></div>
<script type="module">
  window.log = [];
  window.__BUILD_COMMIT__ = 'abc1234';
  window.__BUILD_TIME__ = '2026-12-31T12:00:00Z';
  const files = await Promise.all(${JSON.stringify(FILES)}.map((name) => import('./' + name + '.js')));
  window.kit = Object.assign({}, ...files);
</script>`;

export interface Spot {
  x: number;
  y: number;
}
/** A place on the page, or an element by its selector. */
type Where = Spot | string;
/** A hurried finger slides a little as it lifts, down, up or to a side. */
export const WAYS = [[0, 20], [0, -20], [20, 0], [-20, 0]] as const;

export async function smallPage(style = PLACES) {
  const folder = mkdtempSync(join(tmpdir(), 'dandoku-kit-page-'));
  writeFileSync(join(folder, 'index.html'), html(style));
  for (const name of readdirSync(WEB)) {
    if (!FILES.includes(name.replace(/\.ts$/, ''))) continue;
    const code = stripTypeScriptTypes(readFileSync(new URL(name, WEB), 'utf8')).replaceAll(/from '(\.\/[\w-]+)\.ts'/g, "from '$1.js'");
    writeFileSync(join(folder, name.replace(/\.ts$/, '.js')), code);
  }
  const host = await startHost();
  host.root = folder;
  const browser = await startBrowser();
  let tab = await browser.tab();

  /** Run a function in the page. It sees `kit` and `log`, and nothing from the test but its arguments. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const run = <A extends unknown[], T>(fn: (...args: A) => T, ...args: A): Promise<any> => tab.read(`(${fn})(...${JSON.stringify(args)})`);

  const find = async (where: Where): Promise<Spot> => {
    if (typeof where !== 'string') return where;
    const spot = await run((selector) => {
      const box = document.querySelector(selector)?.getBoundingClientRect();
      return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    }, where);
    if (spot === null) throw new Error(`nothing to press: ${where}`);
    return spot;
  };

  /** The fingers that are down, by number. */
  const down = new Map<number, Spot & { id: number }>();
  const touch = (type: string, touchPoints: object[]) => tab.raw('Input.dispatchTouchEvent', { type, touchPoints });
  const mouse = async (type: string, where: Where, more: object = {}): Promise<void> => {
    await tab.raw('Input.dispatchMouseEvent', { type, ...(await find(where)), button: 'left', clickCount: 1, ...more });
  };

  const page = {
    tab: () => tab,
    run,
    /** What has been written to the list since the last time. A slow computer gets a moment to write as many lines as there should be. */
    async log(lines = 0): Promise<string[]> {
      for (const end = Date.now() + 3000; Date.now() < end; await sleep(20)) {
        if ((await run(() => (window as unknown as { log: string[] }).log.length)) >= lines) break;
      }
      return run(() => (window as unknown as { log: string[] }).log.splice(0));
    },
    /** A new page, with what `build` puts on it. In a tab of its own: after two fingers the browser sends the next page in a tab no touches. */
    async open<A extends unknown[]>(build: (...args: A) => void, ...args: A): Promise<void> {
      down.clear();
      const last = tab;
      tab = await browser.tab();
      await last.raw('Page.close');
      await tab.raw('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
      await tab.raw('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await tab.go(host.url);
      await until('the page', 10_000, () => tab.read('Boolean(window.kit)'));
      await run(build, ...args);
    },
    find,

    /** Put a finger down. */
    async press(where: Where, finger = 0): Promise<void> {
      down.set(finger, { ...(await find(where)), id: finger });
      await touch('touchStart', [...down.values()]);
    },
    async slide(where: Where, finger = 0): Promise<void> {
      down.set(finger, { ...(await find(where)), id: finger });
      await touch('touchMove', [...down.values()]);
    },
    async lift(finger = 0): Promise<void> {
      const point = down.get(finger);
      down.delete(finger);
      await touch('touchEnd', point ? [point] : []);
    },
    /** The phone takes the finger away, to scroll or for its own swipe back. */
    async cancel(): Promise<void> {
      down.clear();
      await touch('touchCancel', []);
    },
    /** With a finger. It comes up by the clock and does not wait for a page that is busy. */
    async tap(where: Where): Promise<void> {
      const point = { ...(await find(where)), id: 0 };
      const landed = touch('touchStart', [point]);
      await sleep(30);
      await Promise.all([landed, touch('touchEnd', [point])]);
    },
    /** With a finger that has gone this far by the time it lifts. What came of it, `wait` ms later. */
    async flick(where: Where, dx: number, dy: number, wait = 100): Promise<string[]> {
      const { x, y } = await find(where);
      await page.press({ x, y });
      for (const part of [0.3, 0.6, 1]) await page.slide({ x: x + part * dx, y: y + part * dy });
      await page.lift();
      await sleep(wait);
      return page.log();
    },
    /** Two taps in a hurry, the second by the clock as well and not once the page is done with the first. */
    async twice(first: Where, second: Where = first): Promise<void> {
      const [here, there] = [await find(first), await find(second)];
      const one = page.tap(here);
      await sleep(150);
      await Promise.all([one, page.tap(there)]);
    },

    mouse,
    async click(where: Where, more: object = {}): Promise<void> {
      await mouse('mousePressed', where, more);
      await mouse('mouseReleased', where, more);
    },

    /** A key, with Shift if asked for. */
    async key(name: string, shift = false): Promise<void> {
      const [code, number, text] = { Enter: ['Enter', 13, '\r'], ' ': ['Space', 32, ' '], Tab: ['Tab', 9, undefined], Escape: ['Escape', 27, undefined] }[name] ?? [name, 0, undefined];
      const same = { key: name, code, windowsVirtualKeyCode: number, modifiers: shift ? 8 : 0 };
      await tab.raw('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...same, text });
      await tab.raw('Input.dispatchKeyEvent', { type: 'keyUp', ...same });
    },

    async stop(): Promise<void> {
      await browser.stop();
      host.stop();
      rmSync(folder, { recursive: true, force: true });
    },
  };
  return page;
}
